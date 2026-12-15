// El registro se realiza desde el botón de Google en /login.

import { Navigate } from 'react-router-dom';

export default function Registro() {
  return <Navigate to="/login" replace />;
}
