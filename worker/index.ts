interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
}

const ORIGEN_FRONTEND = 'http://localhost:5173';
const MAX_JSON_BYTES = 250_000;
const MAX_HTML_BYTES = 200_000;

class ErrorApi extends Error {
  constructor(public status: number, mensaje: string) {
    super(mensaje);
  }
}

function json(request: Request, body: unknown, status = 200) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  if (request.headers.get('Origin') === ORIGEN_FRONTEND) {
    headers.set('Access-Control-Allow-Origin', ORIGEN_FRONTEND);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function responderError(request: Request, error: unknown) {
  if (error instanceof ErrorApi) return json(request, { error: error.message }, error.status);
  console.error('Error de API D1', error);
  return json(request, { error: 'Error interno al acceder a D1.' }, 500);
}

async function leerJson(request: Request): Promise<Record<string, unknown>> {
  const texto = await request.text();
  if (new TextEncoder().encode(texto).byteLength > MAX_JSON_BYTES) {
    throw new ErrorApi(400, 'La petición supera el tamaño permitido.');
  }
  try {
    const datos: unknown = JSON.parse(texto);
    if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
      throw new ErrorApi(400, 'El cuerpo debe ser un objeto JSON.');
    }
    return datos as Record<string, unknown>;
  } catch (error) {
    if (error instanceof ErrorApi) throw error;
    throw new ErrorApi(400, 'El cuerpo JSON no es válido.');
  }
}

function textoRequerido(valor: unknown, nombre: string, maximo = 200): string {
  if (typeof valor !== 'string' || !valor.trim()) {
    throw new ErrorApi(400, `${nombre} no puede estar vacío.`);
  }
  if (valor.trim().length > maximo) {
    throw new ErrorApi(400, `${nombre} supera el máximo de ${maximo} caracteres.`);
  }
  return valor.trim();
}

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[caracter] || caracter);
}

function htmlSeguro(html: string): string {
  return html
    .replace(/<(script|iframe|object|svg|math)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(script|iframe|object|svg|math)\b[^>]*\/?\s*>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s+(?:src|href)\s*=\s*(?:"\s*(?:javascript|data):[^"]*"|'\s*(?:javascript|data):[^']*')/gi, '');
}

function textoPlano(html: string): string[] {
  return html
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/(?:p|h2|blockquote|li|ul|ol)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .split('\n')
    .map((parrafo) => parrafo.trim())
    .filter(Boolean);
}

function contenidoHtml(contenido: string): string {
  return /<\/?[a-z][^>]*>/i.test(contenido)
    ? htmlSeguro(contenido)
    : `<p>${escaparHtml(contenido)}</p>`;
}

async function existe(db: D1Database, tabla: 'stories' | 'categories', id: string) {
  const fila = await db.prepare(`SELECT id FROM ${tabla} WHERE id = ?`).bind(id).first();
  return Boolean(fila);
}

async function cargarHistorias(db: D1Database, soloPublicas: boolean) {
  const query = `
    SELECT s.id, s.title, s.summary, s.image_path, s.status, s.visibility,
      s.word_count, s.edited_label, s.reading_time, s.published_label,
      s.bookmark, s.bookmark_color, s.verified, s.category_id,
      c.name AS category, a.name AS author_name, a.initial AS author_initial,
      a.color_bg AS author_color_bg, a.color_text AS author_color_text,
      (SELECT GROUP_CONCAT(t.name, '||')
        FROM story_tags st JOIN tags t ON t.id = st.tag_id
        WHERE st.story_id = s.id) AS tags
    FROM stories s
    JOIN categories c ON c.id = s.category_id
    JOIN authors a ON a.id = s.author_id
    ${soloPublicas ? "WHERE s.visibility = 'Pública' AND s.status = 'Acabada'" : ''}
    ORDER BY s.rowid DESC`;
  const { results } = await db.prepare(query).all<Record<string, unknown>>();
  return results.map((row) => {
    const etiquetas = typeof row.tags === 'string' && row.tags ? row.tags.split('||') : [];
    return {
      id: row.id,
      titulo: row.title,
      resumen: row.summary,
      imagen: row.image_path,
      categoria: row.category,
      categoriaId: row.category_id,
      etiquetas,
      temaTag: etiquetas[0] ? `#${etiquetas[0]}` : undefined,
      estado: row.status,
      visibilidad: row.visibility,
      palabras: row.word_count,
      fechaEdicion: row.edited_label,
      tiempoLectura: row.reading_time,
      fechaPublicacion: row.published_label,
      autor: {
        nombre: row.author_name,
        inicial: row.author_initial,
        colorBg: row.author_color_bg,
        colorTexto: row.author_color_text,
      },
      marcador: row.bookmark,
      marcadorColor: row.bookmark_color,
      verificado: Boolean(row.verified),
    };
  });
}

async function cargarCapitulos(db: D1Database, historiaId: string) {
  const { results } = await db.prepare(`
    SELECT c.id, c.chapter_number, c.title, c.subtitle, c.quote,
      p.position, p.content
    FROM chapters c
    LEFT JOIN chapter_paragraphs p ON p.chapter_id = c.id
    WHERE c.story_id = ?
    ORDER BY c.chapter_number, p.position
  `).bind(historiaId).all<Record<string, unknown>>();

  const capitulos = new Map<number, {
    id: string; numero: number; titulo: unknown; subtitulo: unknown;
    cita?: unknown; texto: string[]; html: string;
  }>();

  for (const row of results) {
    const numero = Number(row.chapter_number);
    let capitulo = capitulos.get(numero);
    if (!capitulo) {
      capitulo = {
        id: String(row.id),
        numero,
        titulo: row.title,
        subtitulo: row.subtitle,
        ...(row.quote ? { cita: row.quote } : {}),
        texto: [],
        html: '',
      };
      capitulos.set(numero, capitulo);
    }
    if (typeof row.content === 'string') {
      const fragmento = contenidoHtml(row.content);
      capitulo.html += fragmento;
      capitulo.texto.push(...textoPlano(fragmento));
    }
  }
  return [...capitulos.values()];
}

async function cargarHistoria(db: D1Database, id: string) {
  const historia = (await cargarHistorias(db, false)).find((item) => item.id === id);
  if (!historia) throw new ErrorApi(404, 'No se encontró la historia.');
  return { ...historia, capitulos: await cargarCapitulos(db, id) };
}

async function crearHistoria(request: Request, db: D1Database) {
  const body = await leerJson(request);
  const id = textoRequerido(body.id, 'El id', 100);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new ErrorApi(400, 'El id de historia no es válido.');
  const titulo = textoRequerido(body.titulo, 'El título');
  const categoriaId = textoRequerido(body.categoriaId, 'La categoría', 100);
  if (!await existe(db, 'categories', categoriaId)) throw new ErrorApi(400, 'La categoría indicada no existe.');

  const existente = await db.prepare('SELECT id FROM stories WHERE id = ?').bind(id).first();
  if (existente) return cargarHistoria(db, id);

  const autor = await db.prepare('SELECT id FROM authors WHERE id = ?').bind('aut-elena').first();
  if (!autor) throw new ErrorApi(500, 'No existe el autor inicial para crear la historia.');

  await db.prepare(`
    INSERT INTO stories (
      id, title, summary, image_path, category_id, author_id, status,
      visibility, word_count, edited_label, reading_time, published_label,
      bookmark, bookmark_color, verified
    ) VALUES (?, ?, '', 'mis-1.jpg', ?, ?, 'Borrador', 'Privada', 0,
      'Creada ahora', '1 min', '', NULL, NULL, 0)
  `).bind(id, titulo, categoriaId, 'aut-elena').run();
  return cargarHistoria(db, id);
}

async function actualizarHistoria(request: Request, db: D1Database, id: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título');
  const estado = textoRequerido(body.estado, 'El estado', 20);
  const visibilidad = textoRequerido(body.visibilidad, 'La visibilidad', 20);
  const categoriaId = textoRequerido(body.categoriaId, 'La categoría', 100);
  if (!['Borrador', 'Acabada'].includes(estado)) throw new ErrorApi(400, 'El estado debe ser Borrador o Acabada.');
  if (!['Privada', 'Pública'].includes(visibilidad)) throw new ErrorApi(400, 'La visibilidad debe ser Privada o Pública.');
  if (!await existe(db, 'stories', id)) throw new ErrorApi(404, 'No se encontró la historia.');
  if (!await existe(db, 'categories', categoriaId)) throw new ErrorApi(400, 'La categoría indicada no existe.');

  await db.prepare(`
    UPDATE stories SET title = ?, status = ?, visibility = ?, category_id = ?,
      edited_label = 'Editado ahora' WHERE id = ?
  `).bind(titulo, estado, visibilidad, categoriaId, id).run();
  return cargarHistoria(db, id);
}

async function crearCapitulo(request: Request, db: D1Database, historiaId: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título del capítulo');
  const numero = Number(body.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > 500) {
    throw new ErrorApi(400, 'El número de capítulo debe estar entre 1 y 500.');
  }
  if (!await existe(db, 'stories', historiaId)) throw new ErrorApi(404, 'No se encontró la historia.');

  const previo = await db.prepare(
    'SELECT id, title FROM chapters WHERE story_id = ? AND chapter_number = ?'
  ).bind(historiaId, numero).first<{ id: string; title: string }>();
  if (previo) return { id: previo.id, numero, titulo: previo.title, html: '', texto: [] };

  const id = crypto.randomUUID();
  await db.prepare(`
    INSERT INTO chapters (id, story_id, chapter_number, title, subtitle, quote)
    VALUES (?, ?, ?, ?, '', NULL)
  `).bind(id, historiaId, numero, titulo).run();
  return { id, numero, titulo, html: '', texto: [] };
}

async function actualizarCapitulo(request: Request, db: D1Database, historiaId: string, capituloId: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título del capítulo');
  if (typeof body.html !== 'string') throw new ErrorApi(400, 'El contenido del capítulo debe ser HTML.');
  if (new TextEncoder().encode(body.html).byteLength > MAX_HTML_BYTES) {
    throw new ErrorApi(400, 'El contenido supera el máximo permitido de 200 KB.');
  }
  const html = htmlSeguro(body.html);
  const capitulo = await db.prepare(
    'SELECT id FROM chapters WHERE id = ? AND story_id = ?'
  ).bind(capituloId, historiaId).first();
  if (!capitulo) throw new ErrorApi(404, 'No se encontró el capítulo de esta historia.');

  await db.batch([
    db.prepare('UPDATE chapters SET title = ? WHERE id = ? AND story_id = ?').bind(titulo, capituloId, historiaId),
    db.prepare('DELETE FROM chapter_paragraphs WHERE chapter_id = ?').bind(capituloId),
    db.prepare('INSERT INTO chapter_paragraphs (chapter_id, position, content) VALUES (?, 1, ?)').bind(capituloId, html),
  ]);
  return { id: capituloId, titulo, html, texto: textoPlano(html) };
}

async function eliminarHistoria(db: D1Database, id: string) {
  if (!await existe(db, 'stories', id)) throw new ErrorApi(404, 'No se encontró la historia.');
  await db.prepare('DELETE FROM stories WHERE id = ?').bind(id).run();
  return { ok: true };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (origin && origin !== ORIGEN_FRONTEND) {
      return json(request, { error: 'Origen no permitido.' }, 403);
    }
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': ORIGEN_FRONTEND,
          'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
          Vary: 'Origin',
        },
      });
    }

    const url = new URL(request.url);
    const partes = url.pathname.split('/').filter(Boolean);
    try {
      if (url.pathname === '/api/health' && request.method === 'GET') {
        const result = await env.DB.prepare('SELECT 1 AS connected').first<{ connected: number }>();
        return json(request, { ok: result?.connected === 1, database: 'narra' });
      }

      if (url.pathname === '/api/stories' && request.method === 'GET') {
        return json(request, await cargarHistorias(env.DB, url.searchParams.get('public') === 'true'));
      }
      if (url.pathname === '/api/stories' && request.method === 'POST') {
        return json(request, await crearHistoria(request, env.DB), 201);
      }
      if (url.pathname === '/api/categories' && request.method === 'GET') {
        const { results } = await env.DB.prepare(
          'SELECT id, name, description, icon, created_label FROM categories ORDER BY name'
        ).all<Record<string, unknown>>();
        return json(request, results.map((row) => ({
          id: row.id,
          nombre: row.name,
          descripcion: row.description,
          icono: row.icon,
          fecha: row.created_label,
        })));
      }
      if (partes[0] === 'api' && partes[1] === 'stories' && partes[2]) {
        const historiaId = decodeURIComponent(partes[2]);
        if (partes.length === 3 && request.method === 'GET') {
          return json(request, await cargarHistoria(env.DB, historiaId));
        }
        if (partes.length === 3 && request.method === 'PUT') {
          return json(request, await actualizarHistoria(request, env.DB, historiaId));
        }
        if (partes.length === 3 && request.method === 'DELETE') {
          return json(request, await eliminarHistoria(env.DB, historiaId));
        }
        if (partes[3] === 'chapters' && partes.length === 4 && request.method === 'POST') {
          return json(request, await crearCapitulo(request, env.DB, historiaId), 201);
        }
        if (partes[3] === 'chapters' && partes[4] && partes.length === 5 && request.method === 'PUT') {
          return json(request, await actualizarCapitulo(request, env.DB, historiaId, decodeURIComponent(partes[4])));
        }
      }
      if (url.pathname.startsWith('/api/')) return json(request, { error: 'Ruta de API no encontrada.' }, 404);
      return env.ASSETS.fetch(request);
    } catch (error) {
      return responderError(request, error);
    }
  },
} satisfies ExportedHandler<Env>;
