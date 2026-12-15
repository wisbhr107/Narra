export async function pedirApi<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const headers = new Headers(opciones.headers);
  if (opciones.body) headers.set('Content-Type', 'application/json');

  const respuesta = await fetch(ruta, { ...opciones, headers });
  const datos = await respuesta.json().catch(() => null) as { error?: string } | T | null;
  if (!respuesta.ok) {
    const mensaje = datos && typeof datos === 'object' && 'error' in datos
      ? datos.error
      : `Error ${respuesta.status} al comunicarse con Narra.`;
    throw new Error(typeof mensaje === 'string' ? mensaje : 'No se pudo completar la operación.');
  }
  return datos as T;
}

export function jsonBody(datos: unknown): string {
  return JSON.stringify(datos);
}
