// Inicio de sesión con Google Identity Services.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/useAuth';

export default function Login() {
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  const botonGoogle = useRef<HTMLDivElement>(null);
  const { iniciarSesionGoogle } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const completarInicio = useCallback(async (respuesta: GoogleCredentialResponse) => {
    if (!respuesta.credential) {
      setError('Inicio de sesión cancelado. Puedes intentarlo de nuevo.');
      return;
    }

    setError('');
    setEnviando(true);
    try {
      await iniciarSesionGoogle(respuesta.credential);
      const estado = location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null;
      const destino = estado?.from;
      navigate(
        destino ? `${destino.pathname || ''}${destino.search || ''}${destino.hash || ''}` : '/mis-historias',
        { replace: true },
      );
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo iniciar sesión con Google.');
    } finally {
      setEnviando(false);
    }
  }, [iniciarSesionGoogle, location.state, navigate]);

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
    const contenedor = botonGoogle.current;
    if (!clientId || clientId === 'PEGAR_AQUI') {
      setError('Configura VITE_GOOGLE_CLIENT_ID en el archivo .env para usar Google.');
      return;
    }
    if (!contenedor) return;

    let activo = true;
    let temporizador = 0;
    const renderizarBoton = () => {
      const identidad = window.google?.accounts.id;
      if (!activo || !identidad) return false;
      contenedor.replaceChildren();
      identidad.initialize({ client_id: clientId, callback: completarInicio });
      identidad.renderButton(contenedor, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        locale: 'es',
        width: 320,
      });
      setError('');
      return true;
    };

    if (renderizarBoton()) return () => { activo = false; contenedor.replaceChildren(); };

    const script = document.querySelector<HTMLScriptElement>('script[src="https://accounts.google.com/gsi/client"]');
    const alCargar = () => {
      if (!renderizarBoton()) setError('No se pudo cargar Google Identity Services. Recarga la página para reintentar.');
    };
    const alFallar = () => setError('No se pudo cargar Google Identity Services. Comprueba tu conexión.');
    script?.addEventListener('load', alCargar);
    script?.addEventListener('error', alFallar);
    temporizador = window.setTimeout(() => {
      if (!renderizarBoton()) alFallar();
    }, 8000);

    return () => {
      activo = false;
      window.clearTimeout(temporizador);
      script?.removeEventListener('load', alCargar);
      script?.removeEventListener('error', alFallar);
      contenedor.replaceChildren();
    };
  }, [completarInicio]);

  return (
    <div className="w-full min-h-[calc(100vh-5rem)] flex flex-col justify-between py-space-md sm:py-space-xl px-margin-mobile sm:px-margin">
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between py-space-sm">
        <div className="flex items-center gap-space-sm">
          <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-surface-container-high text-primary">
            <span className="material-symbols-outlined text-lg">history_edu</span>
          </span>
          <span className="font-label-sm text-label-sm tracking-widest uppercase text-outline">Acceso al Archivo</span>
        </div>
        <span className="font-label-md text-label-md text-outline">Acceso seguro con Google</span>
      </div>

      <div className="w-full max-w-5xl mx-auto my-auto relative">
        <div className="relative w-full bg-surface-container-lowest rounded-xl shadow-[0_12px_40px_rgba(45,36,30,0.08)] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="absolute top-0 right-12 w-8 h-12 bg-secondary-container rounded-b-md shadow-sm z-20 flex items-end justify-center pb-1">
            <span className="material-symbols-outlined text-on-secondary-container text-xs">bookmark</span>
          </div>

          <div className="lg:col-span-5 bg-surface-container-low/75 p-space-xl sm:p-12 flex flex-col justify-between relative overflow-hidden">
            <div className="relative z-10 flex flex-col items-start gap-space-lg">
              <div className="relative flex items-center justify-center w-20 h-20 rounded-full bg-surface-container-high shadow-inner">
                <div className="w-16 h-16 rounded-full bg-surface-container-lowest flex items-center justify-center shadow-sm">
                  <span className="material-symbols-outlined text-3xl text-primary">ink_pen</span>
                </div>
              </div>
              <div className="space-y-space-sm pt-space-xs">
                <span className="font-label-sm text-label-sm uppercase tracking-widest text-secondary font-bold">Cuaderno Personal</span>
                <h1 className="font-headline-lg text-headline-lg text-on-surface leading-tight font-bold">Qué bueno verte de nuevo.</h1>
                <p className="font-body-md text-body-md text-on-surface-variant font-light pt-space-xs">
                  Tu cuaderno sigue donde lo dejaste. Las palabras inacabadas y la tinta viva aguardan tu trazo.
                </p>
              </div>
            </div>
            <div className="relative z-10 pt-space-xl mt-space-lg flex items-center gap-space-md">
              <div className="w-10 h-10 rounded-full bg-surface-container flex items-center justify-center text-primary-container">
                <span className="material-symbols-outlined text-xl">auto_stories</span>
              </div>
              <div className="flex flex-col">
                <span className="font-label-sm text-label-sm text-outline uppercase tracking-wider">Estado de tu tomo</span>
                <span className="font-label-lg text-label-lg text-on-surface font-semibold">Tinta lista para continuar</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-surface-container-lowest p-space-xl sm:p-12 flex flex-col justify-center relative">
            <div className="max-w-md w-full mx-auto flex flex-col gap-space-lg">
              <div className="space-y-space-xs">
                <span className="font-label-sm text-label-sm text-outline tracking-wider uppercase font-semibold">Ingreso de Cronista</span>
                <h2 className="font-headline-md text-headline-md text-on-surface font-bold">Iniciar sesión</h2>
                <p className="font-body-sm text-body-sm text-on-surface-variant">
                  Entra con tu cuenta de Google. Si es tu primera vez, tu cuaderno se crea automáticamente.
                </p>
              </div>

              {error && (
                <div role="alert" className="w-full rounded-xl bg-error-container/40 p-space-md flex items-start gap-space-sm text-on-surface shadow-sm">
                  <span className="material-symbols-outlined text-tertiary" aria-hidden="true">error</span>
                  <p className="font-body-sm text-body-sm text-on-surface-variant">{error}</p>
                </div>
              )}

              <div className="min-h-12" onClick={() => setError('')}>
                <div ref={botonGoogle} aria-label="Iniciar sesión con Google" />
              </div>
              {enviando && <p role="status" className="font-label-sm text-label-sm text-outline">Verificando tu cuenta…</p>}
              <p className="font-label-sm text-label-sm text-outline">
                Al continuar, Google verificará tu cuenta y Narra guardará tu perfil en la base de datos local.
              </p>
              <Link to="/" className="font-label-md text-label-md text-primary hover:underline">Volver al inicio</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
