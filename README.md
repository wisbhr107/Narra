# Narra — Crónicas, memorias y cuadernos personales

Narra es una aplicación web artesanal escrita en TypeScript para escribir, organizar y leer historias y diarios personales. Diseñada con una estética editorial cálida de vitela, papel pautado y tipografías literarias (*Merriweather* y *Plus Jakarta Sans*).

---

## 🚀 Instalación y ejecución

1. **Instalar dependencias:**
   ```bash
   npm install
   ```

2. **Iniciar la API y el servidor de desarrollo** (en dos terminales):
   ```bash
   npm run dev:api
   ```
   ```bash
   npm run dev
   ```

3. **Compilar para producción:**
   ```bash
   npm run build
   ```

4. **Comprobar los tipos sin generar archivos:**
   ```bash
   npm run typecheck
   ```

---

## 👥 Cuentas de demostración

El sistema incluye autenticación simulada persistida en `localStorage` con dos perfiles de prueba:

| Rol | Correo | Contraseña | Acceso |
|---|---|---|---|
| **Administrador** | `admin@narra.com` | `admin12345` | Acceso total, incluyendo `/admin/categorias` |
| **Cronista / Autor** | `cronista@narra.es` | `tinta12345` | Mis historias y Editor personal |

---

## 📖 Pantallas y Rutas del Proyecto

- `/` — **Inicio**: Catálogo público con buscador en vivo, filtrado por chips y botón para desplegar más historias.
- `/login` — **Iniciar sesión**: Formulario de acceso con alerta de credenciales no coincidentes.
- `/registro` — **Crear cuenta**: Formulario con validación de correo y contraseña (mínimo 8 caracteres).
- `/mis-historias` — **Mis historias** *(Ruta protegida)*: Barra lateral artesanal, filtros por categoría/etiqueta/orden, alternador de vista cuadrícula/lista y opciones para editar y eliminar crónicas.
- `/editor/:id` — **Editor de Manuscrito** *(Ruta protegida)*: Hoja de papel pautado editable con `contentEditable`, contador de palabras en tiempo real, pestañas laterales deslizables con CSS puro (Apariencia, Pegatinas, Imágenes, Texto), botón Guardar con animación de estado y pluma flotante con Asistente de Escritura.
- `/historia/:id` — **Lectura**: Vista de libro con barra superior de progreso vinculada al scroll, índice interactivo de capítulos y botones anterior/siguiente.
- `/admin/categorias` — **Gestión de categorías** *(Solo Administrador)*: Tabla para crear, renombrar y eliminar categorías, con diálogo de bloqueo para categorías que tienen historias asignadas.
# Cloudflare D1 y Worker

El Worker lee y guarda historias, capítulos y categorías en D1. El inicio de sesión sigue usando las cuentas locales guardadas en `localStorage`.

## Desarrollo local aislado

`npm run dev:api` ejecuta Wrangler con `--local` y persiste D1 en `.wrangler/narra-copy`. El archivo `wrangler.jsonc` no activa `remote: true`, por lo que este entorno no debe escribir en la base remota. Al arrancar, Wrangler debe mostrar `env.DB (narra) D1 Database local` y una dirección local como `http://127.0.0.1:8787`.

Para iniciar el proyecto, abre dos terminales:

```bash
npm run dev:api
```

```bash
npm run dev
```

El Worker conserva los datos entre reinicios en `.wrangler/narra-copy`. Para reconstruir la copia local a partir de la exportación incluida en `docs/bd/` (esto reemplaza los datos de esa copia local):

```bash
npx wrangler d1 execute narra --local --persist-to .wrangler/narra-copy --file docs/bd/narra-d1-remota-2026-11-17.sql
```

La exportación contiene los datos de la D1 remota y está excluida de Git. El comando de arriba lleva `--local`; no lo cambies por `--remote` para las pruebas de este proyecto. Para usar la base remota en el futuro habrá que decidirlo explícitamente y cambiar la configuración de Wrangler.

## Rutas de la API

- `GET /api/health`, `GET /api/stories`, `GET /api/stories/:id` y `GET /api/categories` leen datos.
- `POST /api/stories` crea una historia y `PUT /api/stories/:id` guarda sus metadatos.
- `POST /api/stories/:id/chapters` crea un capítulo y `PUT /api/stories/:id/chapters/:chapterId` guarda su contenido HTML.
- `DELETE /api/stories/:id` elimina una historia; la base tiene `ON DELETE CASCADE` para sus capítulos y párrafos.

## Pruebas manuales del editor

1. Abre una historia, escribe en el editor, pulsa **Guardar**, recarga la página y comprueba que el texto siga ahí.
2. Edita el capítulo 1, cambia a `2/4` y escribe algo; vuelve al capítulo 1 y recarga para comprobar que cada capítulo conserva su texto.
3. En **Mis historias**, pulsa **Nueva historia** y comprueba que aparece en la lista.
4. Pulsa **Eliminar** en una historia, confirma y verifica que desaparezca de la lista local.
5. Con el editor abierto, detén `npm run dev:api` con `Ctrl+C`, escribe algo y espera el autoguardado: debe aparecer **Error al guardar** y el texto debe seguir visible. Reinicia `npm run dev:api`, pulsa **Guardar** y comprueba que se guarde.
