# Narra — Crónicas, memorias y cuadernos personales

Narra es una aplicación web escrita en TypeScript para escribir, organizar y leer historias personales.

## Inicio local

1. Instala dependencias con `npm install`.
2. Configura Google Identity Services siguiendo la sección siguiente.
3. Abre dos terminales: en una ejecuta `npm run dev:api`; en la otra, `npm run dev`.
4. Abre la dirección que muestra Vite, normalmente `http://localhost:5173`.

## Inicio de sesión Google en desarrollo

El registro se realiza automáticamente en el primer acceso con Google. La ruta `/registro` redirige a `/login`.

1. En Google Cloud crea un cliente OAuth de tipo aplicación web.
2. Añade `http://localhost:5173` como origen JavaScript autorizado.
3. Copia `.env.example` a `.env` y pega el ID de cliente en `VITE_GOOGLE_CLIENT_ID`.
4. Copia `.dev.vars.example` a `.dev.vars`. Pon el mismo ID en `GOOGLE_CLIENT_ID` y genera localmente un valor aleatorio largo para `SESSION_SECRET` (por ejemplo, con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
5. Reinicia Vite y Wrangler después de cambiar las variables.

No pongas secretos en `VITE_*`: Vite los publica en el navegador. El secreto de sesión solo va en `.dev.vars`, que está ignorado por Git. En este flujo el navegador recibe de Google una credencial; el Worker la valida y crea una cookie de sesión HttpOnly.

## Datos locales

`npm run dev:api` ejecuta Wrangler con `--local` y guarda D1 en `.wrangler/narra-copy`. `wrangler.jsonc` no activa `remote: true`. El Worker de desarrollo debe mostrar que el binding D1 está en modo local y escuchar en `http://127.0.0.1:8787`. La interfaz Vite usa la API local configurada en el proyecto.

Para iniciar los servidores, usa dos terminales:

```bash
npm run dev:api
npm run dev
```

La copia local persiste entre reinicios. Para reconstruirla desde una exportación local existente (esto reemplaza los datos de esa copia):

```bash
npx wrangler d1 execute narra --local --persist-to .wrangler/narra-copy --file docs/bd/narra-d1-remota-2026-11-17.sql
```

No uses `--remote` para estas pruebas locales.

## Rutas principales

- `/`: catálogo de historias.
- `/login`: acceso con Google.
- `/registro`: redirige al acceso con Google.
- `/mis-historias`: historias de la sesión.
- `/editor/:id`: editor de capítulos.
- `/historia/:id`: lectura.
- `/admin/categorias`: gestión restringida al rol administrador.

## API

- `GET /api/health`, `GET /api/stories`, `GET /api/stories/:id`, `GET /api/categories`.
- `POST /api/auth/google`, `GET /api/auth/me`, `POST /api/auth/logout`.
- `POST /api/stories`, `PUT /api/stories/:id`.
- `POST /api/stories/:id/chapters`, `PUT /api/stories/:id/chapters/:chapterId`.
- `DELETE /api/stories/:id`.

## Comprobaciones

```bash
npm run typecheck
npm run lint
npm run build
```

