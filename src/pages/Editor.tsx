// src/pages/Editor.jsx
// Pantalla del Editor de Manuscritos con TipTap, autoguardado y paneles CSS

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Editor as TiptapEditor } from '@tiptap/core';
import { ASSETS } from '../data/datosEjemplo';
import PanelLateral from '../components/PanelLateral';
import HojaEscritura from '../components/HojaEscritura';
import Pluma from '../components/Pluma';
import type { AparienciaEditor, BorradorEditor, Historia, PaginaManuscrito } from '../types';
import { useContenidoRemoto } from '../hooks/useContenidoRemoto';
import { jsonBody, pedirApi } from '../api/narra';

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (caracter) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[caracter] || caracter);
}

function paginasDeHistoria(historia: Historia | null): Record<number, PaginaManuscrito> {
  return Object.fromEntries((historia?.capitulos ?? []).map((capitulo) => [capitulo.numero, {
    id: capitulo.id,
    capitulo: capitulo.titulo,
    html: capitulo.html || capitulo.texto.map((parrafo) => `<p>${escaparHtml(parrafo)}</p>`).join(''),
  }]));
}

function leerBorrador(clave: string): BorradorEditor | null {
  try {
    const valor = localStorage.getItem(clave);
    return valor ? JSON.parse(valor) as BorradorEditor : null;
  } catch {
    return null;
  }
}

function crearHistoriaEnBlanco(id: string, borrador: BorradorEditor): Historia {
  return {
    id,
    titulo: borrador.titulo || 'Nueva historia',
    resumen: '',
    imagen: 'mis-1.jpg',
    categoria: borrador.categoria || 'Fantasía',
    categoriaId: borrador.categoriaId || 'cat-1',
    estado: borrador.estado || 'Borrador',
    visibilidad: borrador.visibilidad || 'Privada',
    capitulos: [],
  };
}

function CrearHistoriaRuta() {
  const navigate = useNavigate();
  const intentoRef = useRef(false);
  const [intento, setIntento] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (intentoRef.current) return;
    intentoRef.current = true;
    const clave = 'narra_historia_nueva_id';
    const id = sessionStorage.getItem(clave) || crypto.randomUUID();
    sessionStorage.setItem(clave, id);
    pedirApi<Historia>('/api/stories', {
      method: 'POST',
      body: jsonBody({ id, titulo: 'Nueva historia', categoriaId: 'cat-1' }),
    }).then((historia) => {
      sessionStorage.removeItem(clave);
      navigate(`/editor/${historia.id}`, { replace: true });
    }).catch((fallo: unknown) => {
      intentoRef.current = false;
      setError(fallo instanceof Error ? fallo.message : 'No se pudo crear la historia.');
    });
  }, [intento, navigate]);

  return (
    <div className="mx-auto max-w-3xl px-margin py-space-xl text-center">
      <p role={error ? 'alert' : 'status'} className={error ? 'text-tertiary' : 'text-on-surface-variant'}>
        {error || 'Creando historia en D1…'}
      </p>
      {error && <button type="button" onClick={() => { setError(''); setIntento((n) => n + 1); }} className="mt-4 rounded-full bg-primary px-5 py-2 text-on-primary">Reintentar</button>}
    </div>
  );
}

export default function EditorRuta() {
  const { id } = useParams();
  if (!id || id === 'nueva') return <CrearHistoriaRuta />;
  return <EditorExistente key={id} id={id} />;
}

function EditorExistente({ id }: { id: string }) {
  const { datos: historiaDB, cargando, error } = useContenidoRemoto<Historia>(`/api/stories/${encodeURIComponent(id)}`);
  const [borrador] = useState(() => leerBorrador(`narra_borrador_${id}`));
  const historia = historiaDB || (borrador ? crearHistoriaEnBlanco(id, borrador) : null);

  if (cargando) return <p role="status" className="mx-auto max-w-3xl px-margin py-space-xl text-center">Cargando manuscrito desde Cloudflare D1…</p>;
  if (error && !borrador) return <p role="alert" className="mx-auto max-w-3xl px-margin py-space-xl text-center text-tertiary">{error}</p>;
  if (!historia) return <p role="alert" className="mx-auto max-w-3xl px-margin py-space-xl text-center">No encontramos este manuscrito.</p>;

  return <Editor id={id} historia={historia} borrador={borrador} />;
}

function Editor({ id, historia, borrador }: { id: string; historia: Historia; borrador: BorradorEditor | null }) {
  const [titulo, setTitulo] = useState(borrador?.titulo ?? historia.titulo);
  const [paginaActual, setPaginaActual] = useState(1);
  const [paginas, setPaginas] = useState<Record<number, PaginaManuscrito>>(() => ({
    ...paginasDeHistoria(historia),
    ...borrador?.paginas,
  }));
  const [capitulosPendientes, setCapitulosPendientes] = useState<number[]>(() =>
    borrador?.capitulosPendientes ?? Object.keys(borrador?.paginas ?? {}).map(Number)
  );
  const [historiaPendiente, setHistoriaPendiente] = useState(() =>
    borrador?.historiaPendiente ?? Boolean(borrador && borrador.titulo !== historia.titulo)
  );
  const estado = borrador?.estado ?? historia.estado ?? 'Borrador';
  const visibilidad = borrador?.visibilidad ?? historia.visibilidad ?? 'Privada';
  const categoriaId = borrador?.categoriaId ?? historia.categoriaId ?? 'cat-1';
  const [estadoGuardado, setEstadoGuardado] = useState(borrador ? 'Error al guardar' : 'Guardado en D1');

  const [palabras, setPalabras] = useState(0);
  const [panelAbierto, setPanelAbierto] = useState<string | null>(null);
  const [apariencia, setApariencia] = useState<AparienciaEditor>({ colorPapel: '#ffffff', fuente: 'Merriweather' });
  const [editor, setEditor] = useState<TiptapEditor | null>(null);
  const [toolbarVersion, setTick] = useState(0);
  const actualizarEstadoEditor = useCallback(() => setTick((tick) => tick + 1), []);
  const hayCambios = historiaPendiente || capitulosPendientes.length > 0;

  const marcarCapituloPendiente = useCallback((numero: number) => {
    setCapitulosPendientes((prev) => prev.includes(numero) ? prev : [...prev, numero]);
    setEstadoGuardado('Cambios pendientes');
  }, []);

  const togglePanel = (nombre: string) => {
    setPanelAbierto((prev) => (prev === nombre ? null : nombre));
  };

  const handleActualizarContenido = useCallback((html: string, totalPalabras: number) => {
    const contenido = html === '<p></p>' && !paginas[paginaActual]?.html ? '' : html;
    if ((paginas[paginaActual]?.html || '') !== contenido) marcarCapituloPendiente(paginaActual);
    setPaginas((prev) => ({
      ...prev,
      [paginaActual]: { ...prev[paginaActual], html: contenido },
    }));
    setPalabras(totalPalabras);
  }, [paginaActual, paginas, marcarCapituloPendiente]);

  const handleCambiarCapitulo = useCallback((capitulo: string) => {
    marcarCapituloPendiente(paginaActual);
    setPaginas((prev) => ({
      ...prev,
      [paginaActual]: { ...prev[paginaActual], capitulo },
    }));
  }, [paginaActual, marcarCapituloPendiente]);

  const cambiarTitulo = (valor: string) => {
    setTitulo(valor);
    setHistoriaPendiente(true);
    setEstadoGuardado('Cambios pendientes');
  };

  const cambiarPagina = async (numero: number) => {
    await guardar();
    setPaginaActual(numero);
  };

  const guardar = useCallback(async () => {
    if (!historiaPendiente && capitulosPendientes.length === 0) return;
    setEstadoGuardado('Guardando...');
    try {
      if (historiaPendiente) {
        await pedirApi(`/api/stories/${encodeURIComponent(id)}`, {
          method: 'PUT',
          body: jsonBody({ titulo, estado, visibilidad, categoriaId }),
        });
      }

      for (const numero of [...capitulosPendientes].sort((a, b) => a - b)) {
        const pagina = paginas[numero];
        if (!pagina) continue;
        if (pagina.id) {
          await pedirApi(`/api/stories/${encodeURIComponent(id)}/chapters/${encodeURIComponent(pagina.id)}`, {
            method: 'PUT',
            body: jsonBody({ titulo: pagina.capitulo || `Capítulo ${numero}`, html: pagina.html || '' }),
          });
        } else {
          const nuevo = await pedirApi<{ id: string }>(`/api/stories/${encodeURIComponent(id)}/chapters`, {
            method: 'POST',
            body: jsonBody({ numero, titulo: pagina.capitulo || `Capítulo ${numero}` }),
          });
          setPaginas((prev) => ({ ...prev, [numero]: { ...prev[numero], id: nuevo.id } }));
          await pedirApi(`/api/stories/${encodeURIComponent(id)}/chapters/${encodeURIComponent(nuevo.id)}`, {
            method: 'PUT',
            body: jsonBody({ titulo: pagina.capitulo || `Capítulo ${numero}`, html: pagina.html || '' }),
          });
        }
      }

      localStorage.removeItem(`narra_borrador_${id}`);
      setHistoriaPendiente(false);
      setCapitulosPendientes([]);
      setEstadoGuardado('Guardado hace unos segundos');
    } catch {
      setEstadoGuardado('Error al guardar');
    }
  }, [categoriaId, capitulosPendientes, estado, historiaPendiente, id, paginas, titulo, visibilidad]);

  useEffect(() => {
    if (!hayCambios) return;
    const borradorLocal: BorradorEditor = {
      titulo,
      paginas,
      capitulosPendientes,
      historiaPendiente,
      estado,
      visibilidad,
      categoriaId,
      categoria: historia.categoria,
    };
    try {
      localStorage.setItem(`narra_borrador_${id}`, JSON.stringify(borradorLocal));
    } catch {
      // El texto permanece en pantalla aunque el navegador no pueda guardarlo localmente.
    }
    const temporizador = window.setTimeout(() => { void guardar(); }, 1500);
    return () => window.clearTimeout(temporizador);
  }, [categoriaId, capitulosPendientes, estado, guardar, hayCambios, historia.categoria, historiaPendiente, id, paginas, titulo, visibilidad]);

  return (
    <div className="w-full pt-20 bg-background min-h-screen">
      <div className="relative w-full py-space-lg px-margin flex justify-center items-start overflow-hidden bg-[radial-gradient(#f0dfd6_1px,transparent_1px)] [background-size:24px_24px] min-h-[calc(100vh-5rem)]">
        {/* Pestañas fijas a la izquierda */}
        <aside className="hidden lg:flex flex-col gap-space-xs fixed left-6 top-32 z-30">
          {[
            { id: 'texto', label: 'Texto', icono: 'edit_note' },
            { id: 'pegatinas', label: 'Pegatinas', icono: 'sentiment_satisfied' },
            { id: 'imagenes', label: 'Imágenes', icono: 'add_photo_alternate' },
            { id: 'apariencia', label: 'Apariencia', icono: 'palette' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => togglePanel(tab.id)}
              className={`flex items-center gap-2 pl-4 pr-6 py-2.5 rounded-r-2xl shadow-sm hover:translate-x-1.5 transition-all text-left ${
                panelAbierto === tab.id ? 'bg-primary text-on-primary font-bold' : 'bg-surface-container-high text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-lg">{tab.icono}</span>
              <span className="font-label-md text-label-md">{tab.label}</span>
            </button>
          ))}
        </aside>

        {/* Panel lateral desplegable */}
        <PanelLateral
          panelAbierto={panelAbierto}
          onCerrar={() => setPanelAbierto(null)}
          editor={editor}
          toolbarVersion={toolbarVersion}
          apariencia={apariencia}
          onCambiarApariencia={setApariencia}
        />

        {/* Espacio central de escritura: se desplaza a la derecha con CSS al abrir el panel */}
        <div
          className="w-full max-w-4xl flex flex-col items-center z-10 transition-transform duration-300"
          style={{ transform: panelAbierto ? 'translateX(110px)' : 'translateX(0)' }}
        >
          {/* Barra superior de métricas y guardado */}
          <div className="w-full max-w-[760px] mb-space-md flex items-center justify-between gap-space-sm px-2">
            <div className="flex items-center gap-space-sm">
              <span className="px-space-md py-1 rounded-full bg-surface-container-low shadow-sm font-label-sm text-label-sm font-semibold text-on-surface">
                Palabras: <span className="text-primary font-bold">{palabras}</span>
              </span>
              <span className="w-8 h-8 rounded-full bg-surface-container-low shadow-sm flex items-center justify-center font-label-sm text-label-sm font-bold">
                {paginaActual}/4
              </span>
              <span className={`hidden sm:inline font-label-sm text-label-sm ${estadoGuardado === 'Error al guardar' ? 'text-tertiary' : 'text-on-surface-variant'}`} role="status">
                {estadoGuardado}
              </span>
            </div>

            <div className="flex items-center gap-space-md">
              <button
                type="button"
                onClick={() => { void guardar(); }}
                className="px-space-lg py-1.5 rounded-full bg-primary text-on-primary font-label-lg text-label-lg hover:bg-primary-container"
              >
                Guardar
              </button>
              <img alt="Autor" src={ASSETS.avatar} className="w-7 h-7 rounded-full object-cover ring-1 ring-surface-variant" />
            </div>
          </div>

          {/* Hoja editable TipTap */}
          <HojaEscritura
            contenidoInicial={paginas[paginaActual]?.html || ''}
            onActualizarContenido={handleActualizarContenido}
            onEditorCreado={setEditor}
            onEstadoEditor={actualizarEstadoEditor}
            tituloHistoria={titulo}
            onCambiarTitulo={cambiarTitulo}
            capituloTexto={paginas[paginaActual]?.capitulo || `Capítulo ${paginaActual}`}
            onCambiarCapitulo={handleCambiarCapitulo}
            paginaActual={paginaActual}
            totalPaginas={4}
            apariencia={apariencia}
          />

          {/* Paginador inferior */}
          <div className="w-full max-w-[760px] mt-space-md flex items-center justify-between px-2 font-label-md text-label-md text-on-surface-variant">
            <button
              type="button"
              disabled={paginaActual === 1}
              onClick={() => { void cambiarPagina(paginaActual - 1); }}
              className="py-1 px-3 rounded-full hover:bg-surface-container disabled:opacity-40"
            >
              ← Página anterior
            </button>
            <span className="text-xs text-outline font-semibold">Página {paginaActual} de 4</span>
            <button
              type="button"
              disabled={paginaActual === 4}
              onClick={() => { void cambiarPagina(paginaActual + 1); }}
              className="py-1 px-3 rounded-full hover:bg-surface-container disabled:opacity-40"
            >
              Página siguiente →
            </button>
          </div>
        </div>

        {/* Pluma flotante */}
        <Pluma onInsertarIdea={(ideaHtml) => editor?.chain().focus().insertContent(ideaHtml).run()} />
      </div>
    </div>
  );
}
