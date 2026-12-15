import { useCallback, useEffect, useState } from 'react';
import { pedirApi, jsonBody } from '../api/narra';
import { AuthContext } from './authContextInstance';
import type { ContextoAuth, RolUsuario, Usuario } from '../types';

interface UsuarioApi {
  id: string;
  name: string;
  email: string;
  role: RolUsuario;
  avatar: string | null;
}

interface AuthProviderProps {
  children: import('react').ReactNode;
}

function convertirUsuario(usuario: UsuarioApi): Usuario {
  return {
    id: usuario.id,
    nombre: usuario.name,
    email: usuario.email,
    rol: usuario.role,
    avatar: usuario.avatar || undefined,
  };
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    const controlador = new AbortController();
    pedirApi<UsuarioApi>('/api/auth/me', { signal: controlador.signal })
      .then((datos) => setUsuario(convertirUsuario(datos)))
      .catch(() => {
        if (!controlador.signal.aborted) setUsuario(null);
      })
      .finally(() => {
        if (!controlador.signal.aborted) setCargando(false);
      });
    return () => controlador.abort();
  }, []);

  const iniciarSesionGoogle = useCallback(async (credential: string) => {
    const datos = await pedirApi<UsuarioApi>('/api/auth/google', {
      method: 'POST',
      body: jsonBody({ credential }),
    });
    const cuenta = convertirUsuario(datos);
    setUsuario(cuenta);
    return cuenta;
  }, []);

  const cerrarSesion = useCallback(async () => {
    try {
      await pedirApi('/api/auth/logout', { method: 'POST' });
      setUsuario(null);
    } finally {
      window.google?.accounts.id.disableAutoSelect();
    }
  }, []);

  const contexto: ContextoAuth = { usuario, cargando, iniciarSesionGoogle, cerrarSesion };
  return <AuthContext.Provider value={contexto}>{children}</AuthContext.Provider>;
}
