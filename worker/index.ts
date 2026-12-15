import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';

interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  GOOGLE_CLIENT_ID: string;
  SESSION_SECRET: string;
}

interface Usuario {
  id: string;
  name: string;
  email: string;
  role: string;
  avatar_path: string | null;
  author_id: string | null;
}

interface HistoriaAcceso {
  owner_id: string | null;
  status: string;
  visibility: string;
}

const ORIGEN_FRONTEND = 'http://localhost:5173';
const COOKIE_SESION = 'narra_session';
const DURACION_SESION = 60 * 60 * 24 * 7;
const MAX_JSON_BYTES = 250_000;
const MAX_HTML_BYTES = 200_000;
const CLAVES_GOOGLE = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

class ErrorApi extends Error {
  constructor(public status: number, mensaje: string) {
    super(mensaje);
  }
}

function json(request: Request, body: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  });
  if (request.headers.get('Origin') === ORIGEN_FRONTEND) {
    headers.set('Access-Control-Allow-Origin', ORIGEN_FRONTEND);
  }
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return new Response(JSON.stringify(body), { status, headers });
}

function responderError(request: Request, error: unknown) {
  if (error instanceof ErrorApi) return json(request, { error: error.message }, error.status);
  console.error('Error interno del Worker', error);
  return json(request, { error: 'Error interno al acceder a Narra.' }, 500);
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

function textoOpcional(valor: unknown, maximo = 300): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim().slice(0, maximo) : null;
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

function obtenerClaveSesion(env: Env): Uint8Array {
  const clave = env.SESSION_SECRET?.trim();
  if (!clave || new TextEncoder().encode(clave).length < 32) {
    throw new ErrorApi(500, 'Configura SESSION_SECRET con al menos 32 caracteres.');
  }
  return new TextEncoder().encode(clave);
}

function leerCookie(request: Request, nombre: string): string | null {
  const cookies = request.headers.get('Cookie') || '';
  const encontrada = cookies.split(';').map((parte) => parte.trim()).find((parte) => parte.startsWith(`${nombre}=`));
  return encontrada ? encontrada.slice(nombre.length + 1) : null;
}

function cookieSesion(request: Request, token: string): string {
  const segura = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_SESION}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${DURACION_SESION}${segura}`;
}

function cookieBorrada(request: Request): string {
  const segura = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_SESION}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT${segura}`;
}

async function obtenerUsuario(request: Request, env: Env): Promise<Usuario | null> {
  const token = leerCookie(request, COOKIE_SESION);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, obtenerClaveSesion(env), { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string') return null;
    return await env.DB.prepare(`
      SELECT id, name, email, role, avatar_path, author_id
      FROM user_accounts WHERE id = ?
    `).bind(payload.sub).first<Usuario>();
  } catch {
    return null;
  }
}

async function requerirUsuario(request: Request, env: Env): Promise<Usuario> {
  const usuario = await obtenerUsuario(request, env);
  if (!usuario) throw new ErrorApi(401, 'Inicia sesión para continuar.');
  return usuario;
}

function usuarioPublico(usuario: Usuario) {
  return {
    id: usuario.id,
    name: usuario.name,
    email: usuario.email,
    role: usuario.role,
    avatar: usuario.avatar_path,
  };
}

async function firmarSesion(id: string, env: Env): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(id)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(obtenerClaveSesion(env));
}

function datosAutor(nombre: string, id: string) {
  const inicial = Array.from(nombre.trim())[0]?.toLocaleUpperCase('es') || 'N';
  return [id, nombre, inicial, 'bg-primary-fixed', 'text-on-primary-fixed'];
}

async function guardarPerfilGoogle(
  env: Env,
  sub: string,
  email: string,
  nombre: string,
  avatar: string | null,
): Promise<Usuario> {
  const ahora = new Date().toISOString();
  let usuario = await env.DB.prepare(`
    SELECT id, name, email, role, avatar_path, google_sub, author_id
    FROM user_accounts WHERE google_sub = ?
  `).bind(sub).first<Usuario & { google_sub: string | null }>();

  if (!usuario) {
    usuario = await env.DB.prepare(`
      SELECT id, name, email, role, avatar_path, google_sub, author_id
      FROM user_accounts WHERE lower(trim(email)) = ?
    `).bind(email).first<Usuario & { google_sub: string | null }>();
    if (usuario?.google_sub) {
      throw new ErrorApi(409, 'Este correo ya está vinculado a otra cuenta de Google.');
    }
  }

  if (usuario) {
    const authorId = usuario.author_id || crypto.randomUUID();
    const comandos = [];
    if (!usuario.author_id) {
      comandos.push(env.DB.prepare(`
        INSERT INTO authors (id, name, initial, color_bg, color_text)
        VALUES (?, ?, ?, ?, ?)
      `).bind(...datosAutor(nombre, authorId)));
    } else {
      comandos.push(env.DB.prepare(
        'UPDATE authors SET name = ?, initial = ? WHERE id = ?'
      ).bind(nombre, Array.from(nombre.trim())[0]?.toLocaleUpperCase('es') || 'N', authorId));
    }
    comandos.push(env.DB.prepare(`
      UPDATE user_accounts
      SET google_sub = ?, name = ?, avatar_path = ?, last_login_at = ?, author_id = ?
      WHERE id = ?
    `).bind(sub, nombre, avatar, ahora, authorId, usuario.id));
    await env.DB.batch(comandos);
    return {
      ...usuario,
      name: nombre,
      avatar_path: avatar,
      author_id: authorId,
    };
  }

  const userId = crypto.randomUUID();
  const authorId = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare(`
      INSERT INTO authors (id, name, initial, color_bg, color_text)
      VALUES (?, ?, ?, ?, ?)
    `).bind(...datosAutor(nombre, authorId)),
    env.DB.prepare(`
      INSERT INTO user_accounts
        (id, name, email, role, avatar_path, google_sub, created_at, last_login_at, author_id)
      VALUES (?, ?, ?, 'lector', ?, ?, ?, ?, ?)
    `).bind(userId, nombre, email, avatar, sub, ahora, ahora, authorId),
  ]);
  return {
    id: userId,
    name: nombre,
    email,
    role: 'lector',
    avatar_path: avatar,
    author_id: authorId,
  };
}

async function iniciarSesionGoogle(request: Request, env: Env) {
  const clientId = env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) throw new ErrorApi(500, 'Configura GOOGLE_CLIENT_ID para iniciar sesión.');
  obtenerClaveSesion(env);

  const body = await leerJson(request);
  const credential = textoRequerido(body.credential, 'La credencial', 16_384);
  let claims;
  try {
    const verificado = await jwtVerify(credential, CLAVES_GOOGLE, {
      algorithms: ['RS256'],
      issuer: ['accounts.google.com', 'https://accounts.google.com'],
      audience: clientId,
    });
    claims = verificado.payload;
  } catch {
    throw new ErrorApi(401, 'La credencial de Google no es válida o ha caducado.');
  }

  if (claims.email_verified !== true) {
    throw new ErrorApi(403, 'Google no ha verificado este correo electrónico.');
  }
  if (typeof claims.sub !== 'string' || typeof claims.email !== 'string') {
    throw new ErrorApi(401, 'La credencial de Google no contiene una identidad válida.');
  }

  const email = claims.email.trim().toLowerCase();
  if (!email || email.length > 320) throw new ErrorApi(401, 'La credencial no contiene un correo válido.');
  const nombre = textoOpcional(claims.name, 200) || email.split('@')[0];
  const avatar = textoOpcional(claims.picture, 2000);
  const usuario = await guardarPerfilGoogle(env, claims.sub, email, nombre, avatar);
  const token = await firmarSesion(usuario.id, env);
  return { usuario: usuarioPublico(usuario), cookie: cookieSesion(request, token) };
}

async function existe(db: D1Database, tabla: 'stories' | 'categories', id: string) {
  const fila = await db.prepare(`SELECT id FROM ${tabla} WHERE id = ?`).bind(id).first();
  return Boolean(fila);
}

async function cargarHistorias(db: D1Database, filtro: 'publicas' | 'todas' | 'propias', userId?: string) {
  const condicion = filtro === 'publicas'
    ? "WHERE s.visibility = 'Pública' AND s.status = 'Acabada'"
    : filtro === 'propias' ? 'WHERE s.owner_id = ?' : '';
  const consulta = db.prepare(`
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
    ${condicion}
    ORDER BY s.rowid DESC
  `);
  const { results } = filtro === 'propias'
    ? await consulta.bind(userId).all<Record<string, unknown>>()
    : await consulta.all<Record<string, unknown>>();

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
  const historia = (await cargarHistorias(db, 'todas')).find((item) => item.id === id);
  if (!historia) throw new ErrorApi(404, 'No se encontró la historia.');
  return { ...historia, capitulos: await cargarCapitulos(db, id) };
}

async function comprobarPropiedad(db: D1Database, id: string, usuario: Usuario): Promise<HistoriaAcceso> {
  const historia = await db.prepare(
    'SELECT owner_id, status, visibility FROM stories WHERE id = ?'
  ).bind(id).first<HistoriaAcceso>();
  if (!historia) throw new ErrorApi(404, 'No se encontró la historia.');
  if (usuario.role !== 'admin' && historia.owner_id !== usuario.id) {
    throw new ErrorApi(403, 'No tienes permiso para modificar esta historia.');
  }
  return historia;
}

async function crearHistoria(request: Request, env: Env, usuario: Usuario) {
  const body = await leerJson(request);
  const id = textoRequerido(body.id, 'El id', 100);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new ErrorApi(400, 'El id de historia no es válido.');
  const titulo = textoRequerido(body.titulo, 'El título');
  const categoriaId = textoRequerido(body.categoriaId, 'La categoría', 100);
  if (!usuario.author_id) throw new ErrorApi(500, 'La cuenta todavía no tiene un autor asociado.');
  if (!await existe(env.DB, 'categories', categoriaId)) throw new ErrorApi(400, 'La categoría indicada no existe.');

  const existente = await env.DB.prepare('SELECT owner_id FROM stories WHERE id = ?').bind(id).first<{ owner_id: string | null }>();
  if (existente) {
    if (existente.owner_id !== usuario.id && usuario.role !== 'admin') {
      throw new ErrorApi(409, 'El identificador de historia ya está en uso.');
    }
    return cargarHistoria(env.DB, id);
  }

  await env.DB.prepare(`
    INSERT INTO stories (
      id, title, summary, image_path, category_id, author_id, owner_id, status,
      visibility, word_count, edited_label, reading_time, published_label,
      bookmark, bookmark_color, verified
    ) VALUES (?, ?, '', 'mis-1.jpg', ?, ?, ?, 'Borrador', 'Privada', 0,
      'Creada ahora', '1 min', '', NULL, NULL, 0)
  `).bind(id, titulo, categoriaId, usuario.author_id, usuario.id).run();
  return cargarHistoria(env.DB, id);
}

async function actualizarHistoria(request: Request, env: Env, id: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título');
  const estado = textoRequerido(body.estado, 'El estado', 20);
  const visibilidad = textoRequerido(body.visibilidad, 'La visibilidad', 20);
  const categoriaId = textoRequerido(body.categoriaId, 'La categoría', 100);
  if (!['Borrador', 'Acabada'].includes(estado)) throw new ErrorApi(400, 'El estado debe ser Borrador o Acabada.');
  if (!['Privada', 'Pública'].includes(visibilidad)) throw new ErrorApi(400, 'La visibilidad debe ser Privada o Pública.');
  if (!await existe(env.DB, 'categories', categoriaId)) throw new ErrorApi(400, 'La categoría indicada no existe.');

  await env.DB.prepare(`
    UPDATE stories SET title = ?, status = ?, visibility = ?, category_id = ?,
      edited_label = 'Editado ahora' WHERE id = ?
  `).bind(titulo, estado, visibilidad, categoriaId, id).run();
  return cargarHistoria(env.DB, id);
}

async function crearCapitulo(request: Request, env: Env, historiaId: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título del capítulo');
  const numero = Number(body.numero);
  if (!Number.isInteger(numero) || numero < 1 || numero > 500) {
    throw new ErrorApi(400, 'El número de capítulo debe estar entre 1 y 500.');
  }

  const previo = await env.DB.prepare(
    'SELECT id, title FROM chapters WHERE story_id = ? AND chapter_number = ?'
  ).bind(historiaId, numero).first<{ id: string; title: string }>();
  if (previo) return { id: previo.id, numero, titulo: previo.title, html: '', texto: [] };

  const id = crypto.randomUUID();
  await env.DB.prepare(`
    INSERT INTO chapters (id, story_id, chapter_number, title, subtitle, quote)
    VALUES (?, ?, ?, ?, '', NULL)
  `).bind(id, historiaId, numero, titulo).run();
  return { id, numero, titulo, html: '', texto: [] };
}

async function actualizarCapitulo(request: Request, env: Env, historiaId: string, capituloId: string) {
  const body = await leerJson(request);
  const titulo = textoRequerido(body.titulo, 'El título del capítulo');
  if (typeof body.html !== 'string') throw new ErrorApi(400, 'El contenido del capítulo debe ser HTML.');
  if (new TextEncoder().encode(body.html).byteLength > MAX_HTML_BYTES) {
    throw new ErrorApi(400, 'El contenido supera el máximo permitido de 200 KB.');
  }
  const html = htmlSeguro(body.html);
  const capitulo = await env.DB.prepare(
    'SELECT id FROM chapters WHERE id = ? AND story_id = ?'
  ).bind(capituloId, historiaId).first();
  if (!capitulo) throw new ErrorApi(404, 'No se encontró el capítulo de esta historia.');

  await env.DB.batch([
    env.DB.prepare('UPDATE chapters SET title = ? WHERE id = ? AND story_id = ?').bind(titulo, capituloId, historiaId),
    env.DB.prepare('DELETE FROM chapter_paragraphs WHERE chapter_id = ?').bind(capituloId),
    env.DB.prepare('INSERT INTO chapter_paragraphs (chapter_id, position, content) VALUES (?, 1, ?)').bind(capituloId, html),
  ]);
  return { id: capituloId, titulo, html, texto: textoPlano(html) };
}

async function eliminarHistoria(env: Env, id: string) {
  await env.DB.prepare('DELETE FROM stories WHERE id = ?').bind(id).run();
  return { ok: true };
}

function decodificarId(valor: string): string {
  try {
    return decodeURIComponent(valor);
  } catch {
    throw new ErrorApi(400, 'El identificador de la ruta no es válido.');
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');
    if (origin && origin !== ORIGEN_FRONTEND) {
      return json(request, { error: 'Origen no permitido.' }, 403);
    }
    if (['POST', 'PUT', 'DELETE'].includes(request.method) && origin !== ORIGEN_FRONTEND) {
      return json(request, { error: 'La petición necesita un origen válido.' }, 403);
    }
    if (request.method === 'OPTIONS') {
      if (origin !== ORIGEN_FRONTEND) return json(request, { error: 'Origen no permitido.' }, 403);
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

      if (url.pathname === '/api/auth/google' && request.method === 'POST') {
        const resultado = await iniciarSesionGoogle(request, env);
        return json(request, resultado.usuario, 200, { 'Set-Cookie': resultado.cookie });
      }
      if (url.pathname === '/api/auth/me' && request.method === 'GET') {
        const usuario = await requerirUsuario(request, env);
        return json(request, usuarioPublico(usuario));
      }
      if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
        return json(request, { ok: true }, 200, { 'Set-Cookie': cookieBorrada(request) });
      }

      if (url.pathname === '/api/stories' && request.method === 'GET') {
        if (url.searchParams.get('public') === 'true') {
          return json(request, await cargarHistorias(env.DB, 'publicas'));
        }
        const usuario = await requerirUsuario(request, env);
        const historias = usuario.role === 'admin'
          ? await cargarHistorias(env.DB, 'todas')
          : await cargarHistorias(env.DB, 'propias', usuario.id);
        return json(request, historias);
      }
      if (url.pathname === '/api/stories' && request.method === 'POST') {
        const usuario = await requerirUsuario(request, env);
        return json(request, await crearHistoria(request, env, usuario), 201);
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
        const historiaId = decodificarId(partes[2]);
        if (partes.length === 3 && request.method === 'GET') {
          const acceso = await env.DB.prepare(
            'SELECT owner_id, status, visibility FROM stories WHERE id = ?'
          ).bind(historiaId).first<HistoriaAcceso>();
          if (!acceso) throw new ErrorApi(404, 'No se encontró la historia.');
          if (acceso.visibility !== 'Pública' || acceso.status !== 'Acabada') {
            const usuario = await obtenerUsuario(request, env);
            if (!usuario || (usuario.role !== 'admin' && usuario.id !== acceso.owner_id)) {
              throw new ErrorApi(404, 'No se encontró la historia.');
            }
          }
          return json(request, await cargarHistoria(env.DB, historiaId));
        }
        if (partes.length === 3 && request.method === 'PUT') {
          const usuario = await requerirUsuario(request, env);
          await comprobarPropiedad(env.DB, historiaId, usuario);
          return json(request, await actualizarHistoria(request, env, historiaId));
        }
        if (partes.length === 3 && request.method === 'DELETE') {
          const usuario = await requerirUsuario(request, env);
          await comprobarPropiedad(env.DB, historiaId, usuario);
          return json(request, await eliminarHistoria(env, historiaId));
        }
        if (partes[3] === 'chapters' && partes.length === 4 && request.method === 'POST') {
          const usuario = await requerirUsuario(request, env);
          await comprobarPropiedad(env.DB, historiaId, usuario);
          return json(request, await crearCapitulo(request, env, historiaId), 201);
        }
        if (partes[3] === 'chapters' && partes[4] && partes.length === 5 && request.method === 'PUT') {
          const usuario = await requerirUsuario(request, env);
          await comprobarPropiedad(env.DB, historiaId, usuario);
          return json(request, await actualizarCapitulo(request, env, historiaId, decodificarId(partes[4])));
        }
      }
      if (url.pathname.startsWith('/api/')) return json(request, { error: 'Ruta de API no encontrada.' }, 404);
      return env.ASSETS.fetch(request);
    } catch (error) {
      return responderError(request, error);
    }
  },
} satisfies ExportedHandler<Env>;
