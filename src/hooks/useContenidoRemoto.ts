import { useEffect, useState } from 'react';

interface EstadoContenido<T> {
  ruta: string;
  datos: T | null;
  cargando: boolean;
  error: string | null;
}

export function useContenidoRemoto<T>(ruta: string): EstadoContenido<T> {
  const [estado, setEstado] = useState<EstadoContenido<T>>({
    ruta: '',
    datos: null,
    cargando: true,
    error: null,
  });

  useEffect(() => {
    const controlador = new AbortController();
    if (!ruta) return () => controlador.abort();

    fetch(ruta, { signal: controlador.signal })
      .then(async (respuesta) => {
        if (!respuesta.ok) {
          const cuerpo = await respuesta.json().catch(() => null) as { error?: string } | null;
          throw new Error(cuerpo?.error || `Error ${respuesta.status} al cargar el contenido.`);
        }
        return respuesta.json() as Promise<T>;
      })
      .then((datos) => setEstado({ ruta, datos, cargando: false, error: null }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        setEstado({
          ruta,
          datos: null,
          cargando: false,
          error: error instanceof Error ? error.message : 'No se pudo cargar el contenido.',
        });
      });

    return () => controlador.abort();
  }, [ruta]);

  if (!ruta) return { ruta, datos: null, cargando: false, error: null };
  if (estado.ruta !== ruta) return { ruta, datos: null, cargando: true, error: null };
  return estado;
}

const imagenesPorRuta = import.meta.glob('../assets/img/*', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

export function resolverImagenHistoria(ruta: string): string {
  if (!ruta) return '';
  if (/^(https?:|data:|\/)/.test(ruta)) return ruta;
  return imagenesPorRuta[`../assets/img/${ruta}`] || '';
}
