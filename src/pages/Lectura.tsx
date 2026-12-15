// src/pages/Lectura.tsx
// Pantalla de lectura inmersiva de Narra (diseño fiel a Stitch)

import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import type { Historia } from '../types';
import { useContenidoRemoto, resolverImagenHistoria } from '../hooks/useContenidoRemoto';

export default function Lectura() {
  const { id } = useParams();
  const { datos: historia, cargando, error } = useContenidoRemoto<Historia>(`/api/stories/${encodeURIComponent(id || '')}`);

  const [capituloActual, setCapituloActual] = useState(1);
  const [progreso, setProgreso] = useState(25);

  // Barra de progreso vinculada al desplazamiento (scroll)
  useEffect(() => {
    const calcularScroll = () => {
      const top = window.scrollY || document.documentElement.scrollTop;
      const altura = document.documentElement.scrollHeight - window.innerHeight;
      if (altura > 0) {
        const porcentaje = Math.min(Math.max((top / altura) * 100, 5), 100);
        setProgreso(porcentaje);
      }
    };

    window.addEventListener('scroll', calcularScroll, { passive: true });
    return () => window.removeEventListener('scroll', calcularScroll);
  }, []);

  if (cargando) {
    return (
      <div className="w-full min-h-[60vh] flex flex-col items-center justify-center pt-24 text-center px-margin bg-background">
        <div className="w-10 h-10 border-4 border-primary/20 border-t-primary rounded-full animate-spin mb-4" />
        <p role="status" className="font-label-lg text-label-lg text-on-surface-variant">Cargando crónica desde Cloudflare D1…</p>
      </div>
    );
  }

  if (error || !historia) {
    return (
      <div className="w-full min-h-[60vh] flex flex-col items-center justify-center pt-24 text-center px-margin bg-background">
        <span className="material-symbols-outlined text-5xl text-tertiary mb-3">auto_stories</span>
        <h2 className="font-headline-sm text-headline-sm text-on-surface font-bold mb-2">No encontramos esta historia</h2>
        <p role="alert" className="font-body-md text-body-md text-on-surface-variant max-w-md mb-6">{error || 'La historia solicitada no existe o no se pudo cargar.'}</p>
        <Link
          to="/mis-historias"
          className="inline-flex items-center gap-2 px-space-lg py-space-sm rounded-full bg-primary text-on-primary font-label-md text-label-md font-semibold hover:bg-primary-container transition-colors shadow-sm"
        >
          <span className="material-symbols-outlined text-sm">arrow_back</span>
          <span>Volver a Mis historias</span>
        </Link>
      </div>
    );
  }

  const capitulosOriginales = (historia.capitulos ?? []).filter((c) => c && typeof c.numero === 'number');
  const tieneCapitulos = capitulosOriginales.length > 0;

  // Si la historia no tiene capítulos en BD, proporcionamos un capítulo inicial con la sinopsis / texto disponible
  const capitulos = tieneCapitulos
    ? capitulosOriginales
    : [
        {
          numero: 1,
          titulo: historia.titulo || 'Capítulo I — Sinopsis',
          subtitulo: historia.categoria ? `Archivo de ${historia.categoria}` : 'Manuscrito de apertura',
          cita: historia.resumen ? undefined : 'Toda gran crónica comienza con un trazo en blanco.',
          texto: historia.resumen
            ? [historia.resumen]
            : ['Esta obra todavía no tiene capítulos redactados. Puedes abrir el editor para comenzar a escribir.'],
          html: historia.resumen ? `<p>${historia.resumen}</p>` : '<p>Esta obra todavía no tiene capítulos redactados.</p>',
        },
      ];

  const capActivo = capitulos.find((c) => c.numero === capituloActual) || capitulos[0];

  return (
    <div className="w-full bg-background pt-20">
      {/* Barra de progreso de lectura fijada arriba */}
      <div className="sticky top-20 z-40 w-full h-[3px] bg-surface-container-high/60">
        <div className="h-full bg-primary-container transition-all duration-150" style={{ width: `${progreso}%` }} />
      </div>

      <div className="max-w-7xl mx-auto px-margin py-space-xl flex flex-col lg:flex-row gap-space-xl items-start justify-center">
        {/* Barra lateral de la obra */}
        <aside className="w-full lg:w-72 shrink-0 lg:sticky lg:top-28 space-y-space-lg">
          {/* Navegación rápida de vuelta */}
          <Link
            to="/mis-historias"
            className="inline-flex items-center gap-1.5 text-on-surface-variant hover:text-primary font-label-md text-label-md transition-colors"
          >
            <span className="material-symbols-outlined text-base">arrow_back</span>
            <span>Volver a Mis historias</span>
          </Link>

          <div className="bg-surface-container-low rounded-lg p-space-md shadow-sm">
            <div className="w-full aspect-[3/4] rounded-md overflow-hidden relative shadow-md mb-space-md">
              <img src={resolverImagenHistoria(historia.imagen)} alt={historia.titulo} className="w-full h-full object-cover" />
            </div>
            <span className="px-space-xs py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-label-sm text-label-sm font-bold uppercase">
              {historia.categoria}
            </span>
            <h1 className="font-headline-sm text-headline-sm text-on-surface font-bold mt-2 leading-tight">
              {historia.titulo}
            </h1>
            <p className="font-label-sm text-label-sm text-outline mt-1">{historia.autor?.nombre || 'Elena S. Valdés'}</p>

            <div className="mt-space-md pt-space-sm border-t border-surface-variant/40">
              <Link
                to={`/editor/${historia.id}`}
                className="w-full inline-flex items-center justify-center gap-1.5 px-space-md py-2 rounded-xl bg-surface hover:bg-surface-container text-primary font-label-md text-label-md font-semibold transition-colors shadow-xs"
              >
                <span className="material-symbols-outlined text-sm">edit_note</span>
                <span>Editar manuscrito</span>
              </Link>
            </div>
          </div>

          {/* Índice de Capítulos interactivo */}
          <nav className="bg-surface-container-lowest rounded-lg p-space-md shadow-sm">
            <span className="font-label-sm text-label-sm text-outline uppercase font-bold block mb-space-sm">
              Índice del Relato
            </span>
            <ol className="space-y-space-xs">
              {capitulos.map((c) => (
                <li key={c.numero}>
                  <button
                    type="button"
                    onClick={() => {
                      setCapituloActual(c.numero);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className={`w-full text-left p-space-xs rounded-md transition-all flex items-center justify-between ${
                      capituloActual === c.numero ? 'bg-primary-container text-on-primary font-bold shadow-xs' : 'hover:bg-surface-container text-on-surface-variant'
                    }`}
                  >
                    <span className="font-label-md text-label-md truncate">0{c.numero}. {c.titulo}</span>
                    {capituloActual === c.numero && <span className="material-symbols-outlined text-sm">arrow_right</span>}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        {/* Manuscrito central */}
        <main className="w-full max-w-[720px] flex-1">
          {!tieneCapitulos && (
            <div className="mb-space-lg p-space-md bg-surface-container-low rounded-xl border border-surface-variant/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-space-sm shadow-xs">
              <div className="flex items-center gap-space-xs text-on-surface-variant font-body-sm text-body-sm">
                <span className="material-symbols-outlined text-secondary text-lg">info</span>
                <span>Visualizando sinopsis del manuscrito. La historia aún no tiene capítulos divididos.</span>
              </div>
              <Link
                to={`/editor/${historia.id}`}
                className="inline-flex items-center gap-1 px-space-md py-1 rounded-full bg-primary text-on-primary font-label-sm text-label-sm font-semibold hover:bg-primary-container transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-xs">edit</span>
                <span>Escribir en editor</span>
              </Link>
            </div>
          )}

          <article className="bg-surface-container-lowest rounded-lg p-8 sm:p-12 shadow-xl border border-surface-variant/30 [background-image:repeating-linear-gradient(to_bottom,transparent,transparent_31px,rgba(74,62,53,0.045)_31px,rgba(74,62,53,0.045)_32px)]">
            <header className="mb-space-xl text-center space-y-1">
              <span className="font-label-sm text-label-sm text-outline uppercase tracking-widest">{capActivo.subtitulo}</span>
              <h2 className="font-headline-md text-headline-md text-primary italic font-normal">{capActivo.titulo}</h2>
              <div className="flex items-center justify-center gap-2 text-outline text-xs pt-1">
                <span>❦</span><span className="h-[1px] w-12 bg-outline-variant"></span><span>❦</span>
              </div>
            </header>

            {/* Prosa literaria */}
            <section className="space-y-space-lg font-body-md text-body-md text-on-surface leading-[32px]">
              {capActivo.texto && capActivo.texto.length > 0 ? (
                capActivo.texto.map((parrafo, i) => (
                  <p
                    key={i}
                    className={
                      i === 0
                        ? 'text-justify first-letter:float-left first-letter:text-[60px] first-letter:leading-[0.8] first-letter:font-bold first-letter:mr-3 first-letter:text-primary first-letter:font-serif'
                        : 'text-justify indent-8'
                    }
                  >
                    {parrafo}
                  </p>
                ))
              ) : capActivo.html ? (
                <div
                  className="prose max-w-none text-justify leading-[32px] text-on-surface"
                  dangerouslySetInnerHTML={{ __html: capActivo.html }}
                />
              ) : (
                <p className="italic text-outline text-center py-8">
                  Este capítulo aún no tiene texto redactado.
                </p>
              )}

              {capActivo.cita && (
                <div className="my-space-lg p-space-md bg-surface-container-low/80 rounded-lg shadow-inner text-center italic text-primary">
                  «{capActivo.cita}»
                </div>
              )}
            </section>

            {/* Navegación entre capítulos al pie */}
            <div className="mt-space-xl pt-space-md border-t border-outline-variant/30 flex items-center justify-between">
              <button
                type="button"
                disabled={capituloActual <= 1}
                onClick={() => setCapituloActual((p) => Math.max(1, p - 1))}
                className="px-space-md py-1.5 rounded-full bg-surface-container font-label-md text-label-md disabled:opacity-40"
              >
                ← Capítulo anterior
              </button>
              <span className="font-label-sm text-label-sm text-outline">{capituloActual} de {capitulos.length} capítulos</span>
              <button
                type="button"
                disabled={capituloActual >= capitulos.length}
                onClick={() => setCapituloActual((p) => Math.min(capitulos.length, p + 1))}
                className="px-space-md py-1.5 rounded-full bg-primary text-on-primary font-label-md text-label-md disabled:opacity-40"
              >
                Capítulo siguiente →
              </button>
            </div>
          </article>
        </main>
      </div>
    </div>
  );
}
