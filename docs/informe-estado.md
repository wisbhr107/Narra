# Informe de estado del proyecto Narra

**Fecha de revisión:** 15 de diciembre de 2026  
**Alcance:** análisis estático del código, configuración, documentación, esquema de la exportación SQL local y estado de Git. No se consultó la D1 remota. No se ejecutaron migraciones, despliegues ni operaciones de base de datos.

## 1. Resumen ejecutivo

- **Funciona según el código:** navegación, catálogo con datos de D1, lectura de historias, edición TipTap, y CRUD de historias y capítulos por Worker.
- **Simulado o solo local:** login/registro y roles usan `localStorage`; el asistente ofrece frases fijas; categorías se pueden cambiar solo en memoria.
- **Persistencia real implementada:** títulos y capítulos se guardan en D1; el editor conserva borradores pendientes en `localStorage`.
- **Falta:** identidad y permisos en la API, guardar categorías y preferencias del editor, y comprobar el build de esta revisión.
- **Riesgo 1 — crítico:** cualquier cliente que alcance el Worker puede leer o modificar historias; el Worker no autentica ni comprueba propiedad.
- **Riesgo 2 — alto:** las contraseñas de las cuentas locales se comparan como texto plano y son inspeccionables en el navegador.
- **Riesgo 3 — alto:** el Worker sanea HTML con expresiones regulares y la pantalla de lectura puede renderizar HTML directamente.
- **Despliegue:** no considero seguro desplegar la aplicación con la API de escritura abierta y sin autorización de usuarios.

## 2. Tecnologías y dependencias

Versiones resueltas según `package-lock.json`; entre paréntesis figura el rango declarado en `package.json`.

| Paquete | Versión | Uso observado |
|---|---:|---|
| React | 19.3.1 (`^19.3.1`) | Usado en componentes y estado de la interfaz. |
| React DOM | 19.3.1 (`^19.3.1`) | Monta la aplicación en el navegador. |
| React Router DOM | 7.18.4 (`^7.18.4`) | Rutas, enlaces y navegación. |
| Vite | 8.3.4 (`^8.3.4`) | Servidor de desarrollo y compilación. |
| Tailwind CSS | 3.4.19 (`^3.4.19`) | Estilos de utilidad, configurados en `tailwind.config.js`. |
| TipTap | 3.32.2 (`^3.32.2`) | Editor y extensiones listadas abajo. |
| TypeScript | 7.0.2 (`^7.0.2`) | Tipos y comprobación del proyecto. |
| Wrangler | 4.157.0 (`^4.157.0`) | Worker, binding D1 y desarrollo local. |
| `@vitejs/plugin-react` | 6.1.2 (`^6.1.2`) | Integración de React con Vite. |
| `oxlint` | 1.89.0 (`^1.88.0`) | Script `npm run lint`. |
| `postcss` | 8.5.31 (`^8.5.31`) | Procesamiento de CSS configurado por Vite. |
| `autoprefixer` | 10.6.1 (`^10.6.1`) | Plugin configurado en `postcss.config.js`. |
| `@types/react`, `@types/react-dom` | 19.3.0, 19.3.0 | Tipos de desarrollo para React. |
| `@tiptap/react`, `@tiptap/starter-kit` | 3.32.2 | React y conjunto básico de extensiones de TipTap. |
| `@tiptap/extension-character-count` | 3.32.2 | Conteo de palabras del editor. |
| `@tiptap/extension-font-family`, `@tiptap/extension-text-style` | 3.32.2 | `text-style` se importa para familia y tamaño; `extension-font-family` no aparece importado directamente y parece redundante. |
| `@tiptap/extension-highlight` | 3.32.2 | Resaltado. |
| `@tiptap/extension-placeholder` | 3.32.2 | Texto de ayuda vacío en el editor. |
| `@tiptap/extension-text-align` | 3.32.2 | Alineación. |
| `@tiptap/extension-underline` | 3.32.2 | Subrayado. |
| `@tiptap/pm` | 3.32.2 | No hay import directo en `src`; puede ser dependencia de soporte de TipTap, así que no se declara sobrante con certeza. |

**Wrangler:** el nombre del Worker es `narra`, el punto de entrada `worker/index.ts`, y hay dos bindings: `DB` para D1 llamada `narra` y `ASSETS` para `./dist`. `wrangler.jsonc` **no** tiene `"remote": true`. `npm run dev:api` añade `--local` y guarda el estado local en `.wrangler/narra-copy`; Vite reenvía `/api` al Worker local en `127.0.0.1:8787`. El script `deploy` existe, pero no se ejecutó.

## 3. Estructura del proyecto

Árbol resumido, sin `node_modules`, `dist` ni directorios generados:

```text
Narra/
├── docs/
│   ├── bd/                         Exportación SQL y script SQL de capítulos; no se revisaron filas de datos.
│   └── diseno-stitch/              Capturas y HTML de referencia visual para pantallas.
├── public/                         Iconos estáticos.
├── src/
│   ├── api/narra.ts                 Cliente HTTP común para errores y JSON.
│   ├── assets/                      Imágenes, logo y algunos recursos de plantilla.
│   ├── components/                  Tarjetas, cabecera, editor, paneles y elementos reutilizables.
│   ├── context/                     Estado y lógica de autenticación local.
│   ├── data/datosEjemplo.ts         Cuentas locales iniciales, recursos y datos de ejemplo.
│   ├── hooks/useContenidoRemoto.ts  Carga datos de endpoints y resuelve imágenes.
│   ├── layouts/                     Estructura compartida de las páginas.
│   ├── pages/                       Inicio, login, registro, historias, editor, lectura y categorías.
│   ├── App.tsx                      Definición de las rutas.
│   ├── index.css                    Tailwind y estilos globales.
│   └── types.ts                     Tipos de la aplicación.
├── worker/index.ts                 API HTTP y consultas D1.
├── index.html                      Entrada HTML.
├── package.json / package-lock.json Dependencias y comandos.
├── vite.config.ts                  Plugin React y proxy local de `/api`.
├── wrangler.jsonc                  Worker, D1 y Assets.
├── tailwind.config.js               Tema visual.
├── postcss.config.js                Tailwind y Autoprefixer.
├── tsconfig.json                   Opciones TypeScript.
└── README.md                       Instalación, desarrollo y rutas documentadas.
```

## 4. Pantallas y rutas

| Ruta/pantalla | Archivo | Fuente de datos | Qué funciona / qué es visual o simulado |
|---|---|---|---|
| `/` Inicio | `src/pages/Inicio.tsx` | `GET /api/stories?public=true` y `GET /api/categories`; si no hay respuesta no sustituye por historias de ejemplo. | Búsqueda y filtro sobre lo cargado funcionan en cliente. “Desplegar más” solo aumenta el número visible con un temporizador local; las métricas de portada son texto fijo. |
| `/login` Login | `src/pages/Login.tsx` | `localStorage` y cuentas iniciales de `src/data/datosEjemplo.ts`; no usa D1. | Comprueba correo y contraseña localmente. La sesión es un objeto manipulable desde el navegador. |
| `/registro` Registro | `src/pages/Registro.tsx` | `localStorage`; no usa D1. | Crea una cuenta local, exige correo con `@` y contraseña de al menos ocho caracteres. No crea una cuenta de D1. |
| `/mis-historias` Mis historias | `src/pages/MisHistorias.tsx` | `GET /api/stories`; `DELETE /api/stories/:id`. | Lista y eliminación llaman al Worker. Búsqueda/orden y filtros son de interfaz; parte de las opciones de filtro están escritas manualmente. El título lleva a lectura y “Continuar”/“Editar” al editor. |
| `/editor/:id` Editor | `src/pages/Editor.tsx` | `GET /api/stories/:id`; `POST`/`PUT` de historia y capítulos; copia temporal en `localStorage`. | Título y contenido del capítulo se guardan en D1. La paginación es fija en cuatro páginas; algunos paneles y preferencias son decorativos o temporales. |
| `/historia/:id` Lectura | `src/pages/Lectura.tsx` | `GET /api/stories/:id`. | Muestra historia/capítulos y navegación. Si no existen capítulos, presenta una sinopsis o texto de bienvenida generado en la interfaz; no lo guarda. |
| `/admin/categorias` Gestión de categorías | `src/pages/Categorias.tsx` | `GET /api/categories` y `GET /api/stories`. | Conteo de historias se basa en lo cargado. Crear, renombrar y eliminar actualizan solo estado React, no D1; desaparecen al recargar. |
| Aviso de pantalla pequeña | `src/components/AvisoEscritorio.tsx` | Ninguna. | Capa visual `lg:hidden`; pide una ventana de al menos 1024 px. No es una ruta ni una comprobación de funciones del dispositivo. |

`/mis-historias`, `/editor/:id` y `/admin/categorias` se envuelven en `RutaProtegida`. `/historia/:id` es pública. `/editor/nueva` crea primero una historia por API y después navega al editor.

## 5. Editor en detalle

### Editor y formato

`src/components/HojaEscritura.tsx` usa **TipTap** (`useEditor`, `EditorContent`), que presenta un elemento editable basado en `contenteditable`; no se implementa el editor manipulando a mano un `contentEditable` propio. Las extensiones observadas son StarterKit, subrayado, resaltado, alineación, placeholder, conteo de palabras y estilos de fuente.

El panel **Texto** ofrece:

- Tipo y tamaño de letra.
- Negrita, cursiva y subrayado.
- Encabezado de nivel 2, cita, lista con viñetas y lista numerada.
- Alineación izquierda, centrada, derecha y justificada; resaltado ámbar.
- Deshacer y rehacer, desactivados cuando TipTap informa que no hay acción disponible, con texto explicativo.

Los controles muestran estado activo en los botones de formato y alineación. El número de palabras se obtiene de `editor.storage.characterCount.words()` y corresponde al capítulo/página que está abierto, no a una suma calculada de todos los capítulos.

### Páginas y guardado

El editor muestra cuatro páginas fijas. Los capítulos existentes de D1 se convierten en páginas por número; las páginas sin capítulo se crean al guardar. Al cambiar de página se llama a `guardar()` antes de actualizar la página visible. El Worker guarda el título de la historia en `stories`, el título de capítulo en `chapters` y el HTML en `chapter_paragraphs.content`.

Al editar, un efecto guarda un borrador JSON en `localStorage` y programa un `setTimeout` de 1500 ms; la limpieza del efecto cancela el temporizador anterior. El botón **Guardar** ejecuta la misma rutina. Los estados visibles incluyen cambios pendientes, guardando, guardado y error. Si falla la API, el componente mantiene el texto y el borrador local permite recuperarlo; el error se captura sin presentar el mensaje técnico del servidor. No hay un bloqueo contra dos guardados simultáneos, por lo que la sincronización ante ediciones durante una petición no está demostrada.

### Paneles y pluma

| Panel/herramienta | Comportamiento observado | Persistencia |
|---|---|---|
| Texto | Controles TipTap descritos arriba. | Las marcas/estilos forman parte del HTML que se envía al guardar. |
| Pegatinas | Inserta caracteres Unicode ornamentales. | Se guardan como parte del contenido de capítulo. |
| Imágenes | Las opciones “Botánica” y “Faros & Mar” insertan un párrafo de texto con símbolos y una etiqueta de grabado; no insertan una imagen real. | Se guarda ese texto insertado en el HTML. |
| Apariencia | Cambia color del papel y familia tipográfica del contenedor. | Solo estado React; no se guarda en D1 ni en `localStorage`. |
| Pluma/asistente | Ventana flotante fija abajo a la derecha, no panel lateral. Ofrece tres ideas escritas en el código y, al pulsarlas, las inserta como texto HTML. No llama a IA ni a un servicio. | La idea se guarda solo al guardarse el capítulo. |

El guardado automático cubre título de historia, título del capítulo y HTML del capítulo. El código carga estado/visibilidad/categoría y los incluye al actualizar metadatos, pero no se encontraron controles del editor para modificarlos. No guarda las preferencias visuales. El Worker no recalcula `word_count` al guardar, así que el total mostrado en Mis historias puede no reflejar los cambios del editor.

## 6. API y base de datos

### Endpoints observados en `worker/index.ts`

Los parámetros variables de las consultas SQL se envían con `bind()`. La tabla usada por `existe()` se restringe a una unión fija (`stories` o `categories`); no es un nombre de tabla proporcionado por la petición.

| Método y ruta | Función | Validación observada |
|---|---|---|
| `GET /api/health` | Comprueba conexión mediante `SELECT 1`. | Sin datos del usuario. |
| `GET /api/stories` | Lista historias; `?public=true` filtra a públicas y acabadas. | Parámetro de filtro enumerado por comparación exacta. |
| `GET /api/stories/:id` | Devuelve historia y capítulos. | ID usado como valor enlazado; 404 si no existe. No aplica control de propiedad ni filtro de visibilidad. |
| `GET /api/categories` | Lista categorías. | Sin datos del usuario. |
| `POST /api/stories` | Crea historia. | JSON, ID con caracteres admitidos, título y categoría no vacíos, categoría existente; 400 ante datos inválidos. |
| `PUT /api/stories/:id` | Actualiza título, estado, visibilidad y categoría. | Título no vacío; estados/visibilidad dentro de listas admitidas; historia y categoría existentes. |
| `POST /api/stories/:id/chapters` | Crea capítulo. | Historia existente, título no vacío, número entero de 1 a 500; devuelve capítulo existente para número repetido. |
| `PUT /api/stories/:id/chapters/:chapterId` | Actualiza título y reemplaza contenido HTML de capítulo. | Capítulo perteneciente a la historia; título; HTML como texto con límite 200 KB; sanitización regex. Usa `batch()` para actualizar capítulo y párrafo. |
| `DELETE /api/stories/:id` | Borra historia. | Historia existente; borrado usa `bind()`. En el esquema exportado, capítulos y párrafos tienen cascada. |
| `OPTIONS` en API | Respuesta de preflight CORS. | Solo admite el origen configurado. |

El cuerpo JSON tiene límite de 250 KB. La API devuelve mensajes JSON y usa 400 para datos inválidos, 403 para origen rechazado, 404 para ruta/recurso inexistente y 500 para fallos internos. No se ejecutó esta API durante la revisión.

### Esquema local disponible

El esquema siguiente se extrajo de las sentencias `CREATE TABLE` de la exportación local `docs/bd/narra-d1-remota-2026-11-17.sql`; el análisis no imprimió ni utilizó sentencias `INSERT`. Es una instantánea fechada, **no una verificación del esquema remoto actual**.

| Tabla | Columnas y claves observables | Relaciones / borrado |
|---|---|---|
| `user_accounts` | `id` (TEXT, PK), `name`, `email`, `role` (TEXT), `avatar_path` (TEXT). | No declara referencias. No hay columna de contraseña en este esquema. |
| `authors` | `id` (TEXT, PK), `name`, `initial`, `color_bg`, `color_text` (TEXT). | Sin referencias entrantes declaradas en su DDL. |
| `categories` | `id` (TEXT, PK), `name`, `description`, `icon`, `created_label` (TEXT). | Referenciada por `stories`; sin `ON DELETE` explícito en esa relación. |
| `stories` | `id` (TEXT, PK), `title`, `summary`, `image_path`, `category_id`, `author_id`, `topic_tag`, `status`, `visibility`, `word_count`, `edited_label`, `reading_time`, `published_label`, `bookmark`, `bookmark_color`, `verified`. | `category_id → categories.id`; `author_id → authors.id`; sin `ON DELETE` explícito. |
| `tags` | `id` (INTEGER, PK), `name` (TEXT). | Referenciada por `story_tags`. |
| `story_tags` | `story_id` (TEXT), `tag_id` (INTEGER), PK compuesta (`story_id`, `tag_id`). | Referencias a `stories.id` y `tags.id`, ambas `ON DELETE CASCADE`. |
| `chapters` | `id` (TEXT, PK), `story_id`, `chapter_number`, `title`, `subtitle`, `quote`. | `story_id → stories.id ON DELETE CASCADE`. |
| `chapter_paragraphs` | `id` (INTEGER, PK), `chapter_id`, `position`, `content`. | `chapter_id → chapters.id ON DELETE CASCADE`. |
| `d1_migrations` | `id` (INTEGER, PK), `name` (UNIQUE), `applied_at` (TIMESTAMP). | No declara referencias. |

### Qué datos se leen y escriben

- **Inicio:** lee historias públicas acabadas y categorías. No escribe.
- **Mis historias:** lee todas las historias y puede borrar una historia en D1. La cascada del esquema elimina capítulos, párrafos y asociaciones de etiquetas.
- **Editor:** lee una historia/capítulos; crea historias y capítulos y actualiza título, estado, visibilidad, categoría, nombre del capítulo y contenido. No actualiza `word_count` ni las preferencias de apariencia.
- **Lectura:** lee una historia y capítulos. Si falta capítulo, crea una vista de sinopsis en memoria.
- **Categorías:** lee categorías e historias. No tiene endpoints de escritura de categoría: sus acciones son temporales en la página.
- **Login/registro:** no acceden a D1 ni a `user_accounts`.

## 7. Autenticación

`AuthContext.tsx` inicializa `narra_sesion` desde `localStorage`. Si no existe `narra_usuarios`, copia en ese almacenamiento las cuentas demo definidas en `datosEjemplo.ts`. Login compara el correo y la contraseña en el navegador; registro añade un objeto de usuario al mismo almacenamiento y crea sesión automáticamente. **El formato de las contraseñas locales es texto plano, sin hash ni algoritmo criptográfico.** No se reproducen valores.

`RutaProtegida.tsx` permite entrar según la existencia del objeto local de sesión. El rol `admin` también se comprueba solo en React para la ruta de categorías. El valor puede alterarse desde las herramientas del navegador; no protege la API.

El esquema SQL exportado tiene una tabla `user_accounts` con nombre, correo, rol y avatar, pero sin contraseña. No se encontró endpoint de usuarios ni código que enlace las cuentas locales con esos registros. Por tanto, son dos sistemas separados: cuentas/sesiones simuladas del navegador y datos de historias de D1.

## 8. Seguridad

| Prioridad / gravedad | Riesgo concreto y ubicación | Arreglo mínimo recomendado |
|---|---|---|
| P0 — Crítica | `worker/index.ts`: API de lectura y escritura sin autenticar al usuario ni validar que sea propietario. `GET /api/stories` expone todas las historias al no usar el filtro público; un cliente puede enviar `PUT` o `DELETE` directamente. | Antes de exponer datos reales, definir autenticación y autorización en el servidor y comprobar dueño/rol por cada operación. |
| P1 — Alta | `src/context/AuthContext.tsx` y `src/data/datosEjemplo.ts`: contraseñas locales en texto plano; sesión y rol editables en `localStorage`. No sirven como credenciales seguras. | Sustituir autenticación de demostración por un flujo servidor y almacenamiento de contraseñas con hash apropiado; no confiar en el rol del cliente. |
| P1 — Alta | `worker/index.ts` (`htmlSeguro`) usa expresiones regulares propias para sanear HTML; `src/pages/Lectura.tsx` tiene un render con `dangerouslySetInnerHTML` como alternativa. Hay riesgo de XSS si el saneado se evade o llega HTML no saneado a esa rama. | Sanear con una biblioteca mantenida y una lista permitida de elementos/atributos en el servidor; eliminar el render HTML directo innecesario. |
| P1 — Alta | `wrangler.jsonc` y Worker: el origen permitido es solo `http://localhost:5173`. Esto no identifica a una persona ni sustituye autorización; solicitudes sin `Origin` no se rechazan por CORS. | Mantener CORS limitado a orígenes propios y añadir autenticación/autorización del lado Worker. Configurar el origen de producción solo cuando exista un dominio de producción decidido. |
| P2 — Media | `.gitignore` ignora `.env` y `.env.*` excepto `.env.example`, y `docs/bd/*.sql`; **no** ignora `.dev.vars`. Ahora mismo no se encontró `.dev.vars`. | Añadir `.dev.vars` a ignore antes de guardar secretos ahí; verificar que nunca se hayan añadido secretos al historial. |
| P2 — Media | Borradores de editor y cuentas viven en `localStorage`; cualquier script del mismo origen o persona con acceso al navegador puede leerlos. | Mantener allí solo datos de demostración/no sensibles; después trasladar identidad y borradores a un diseño de servidor con acceso controlado. |
| P2 — Media | El origen de producción no está configurado y las peticiones con `Origin` distinto de localhost reciben 403. | Probar y configurar origen de producción cuando se decida el despliegue. |

**Conclusión de seguridad:** no es seguro desplegar tal como está para usuarios reales o historias privadas. `remote: true` está ausente y `dev:api` usa `--local`, pero eso solo describe el modo de desarrollo; no corrige la falta de autenticación de un Worker desplegado.

## 9. Calidad y estado técnico

### Comprobaciones ejecutadas

| Comando | Resultado | Observaciones |
|---|---|---|
| `npm run lint` | **Exit 0.** | Una advertencia `react(preserve-manual-memoization)` en `src/pages/Editor.tsx:168`; oxlint no pudo garantizar que una memoización manual se conserve. |
| `npm run build` | **No ejecutado en esta revisión.** | El script `tsc -b && vite build` escribe artefactos en `dist` y archivos incrementales. Ejecutarlo incumpliría la instrucción de que la única escritura permitida sea este informe. |
| Pruebas funcionales | **No ejecutadas en esta revisión.** | No se arrancó Vite/Worker ni se enviaron peticiones a D1 local o remota. |

### Código, pendientes y Git

- Archivos de tamaño más notable: `src/pages/Editor.tsx` (338 líneas), `src/data/datosEjemplo.ts` (339), `src/components/PanelLateral.tsx` (244), `src/pages/Lectura.tsx` (232), `src/pages/MisHistorias.tsx` (199) y `src/pages/Categorias.tsx` (193). `Editor.tsx` concentra carga, recuperación, autoguardado, navegación y composición de paneles.
- Hay repetición de enlaces a crear historia en varias zonas y estilos/markup extensos dentro de páginas; no se ejecutó una herramienta de cobertura para cuantificar duplicación.
- No se encontraron marcadores `TODO`, `FIXME` o `TBD` en los archivos de código y README consultados; la búsqueda excluyó los SQL y los HTML de Stitch.
- Parecen sin uso directo: `src/App.css`, `src/assets/react.svg`, `src/assets/vite.svg`, y los arrays `CATEGORIAS_INICIALES` y `HISTORIAS_INICIALES` de `datosEjemplo.ts`. La autenticación sí importa `USUARIOS_INICIALES`; varios componentes usan `ASSETS`.
- `@tiptap/extension-font-family` está declarado pero no importado: la pantalla importa `FontFamily` desde `@tiptap/extension-text-style`. `@tiptap/pm` tampoco tiene import directo; confirmar sus dependencias antes de eliminarlo.
- **Estado Git observado antes de crear este informe:** rama `main`; ramas locales: solo `main`; remotas: `origin/main` y `origin/HEAD`. 13 archivos tracked modificados (`.env.example`, `.gitignore`, `README.md`, `package.json`, varios componentes/páginas, `src/types.ts`, `vite.config.ts`) y cuatro rutas sin seguimiento (`src/api/`, `src/hooks/`, `worker/`, `wrangler.jsonc`). Son cambios preexistentes a este informe; no se atribuyen a esta revisión.
- **Commits disponibles (solo hay 3, no 10):**
  1. `acba1bd` — 2026-11-04 — `React reload`
  2. `6bc5016` — 2026-11-03 — `diseño caso completado`
  3. `69d7bd1` — 2026-11-03 — `first commit`
- El remoto Git configurado es `origin`; no se hizo fetch ni se verificó si el servidor tiene commits nuevos.

## 10. Comparación con memoria/requisitos

No se encontró memoria del proyecto, documento de requisitos RF/RNF ni planificación de Sprint 1 en `docs/`. La carpeta contiene diseños de Stitch y SQL, por lo que no es posible comparar el código con requisitos formales sin inventarlos.

## 11. Archivos de entrega

| Elemento | Estado observado |
|---|---|
| README.md | Existe. Explica ejecución, rutas y D1; su descripción antigua del editor menciona `contentEditable` sin explicar que la implementación es TipTap. |
| `docs/diseno-stitch/` | Existe con capturas PNG y HTML de diseño para Inicio, login, registro, lectura, Mis historias, editor, paneles y categorías. No son pruebas funcionales. |
| `docs/bd/` | Contiene una exportación SQL con datos y un script SQL de capítulos. No se copió ni se reprodujo ningún dato del contenido en este informe. Ambos patrones `docs/bd/*.sql` están excluidos por `.gitignore`. |
| `.env.example` | Existe; no se reproducen valores. |
| `.env`, `.dev.vars` | No existen en la raíz al comprobarlos por nombre. No se leyeron sus contenidos. |
| `.gitignore` | Ignora `node_modules`, `dist`, `.wrangler`, archivos `.env*` con excepción de `.env.example` y los SQL de `docs/bd`. Le falta `.dev.vars`. |
| LICENSE | No encontrado. |
| Diagramas/memoria | No se encontraron diagramas técnicos ni memoria de requisitos en `docs/`. |

## 12. Pendientes ordenados

Estimaciones relativas para una persona que ya conoce el código; no incluyen despliegue ni coordinación externa.

| Orden | Pendiente | Esfuerzo | Motivo |
|---:|---|---|---|
| 1 | Definir autenticación real del Worker, propiedad de historias y permisos por operación. | Grande | Riesgo crítico de lectura, modificación y borrado por cualquier cliente. |
| 2 | Reemplazar contraseñas locales en texto plano y roles editables por autenticación de servidor. | Grande | El login actual es demostrativo y no protege recursos. |
| 3 | Usar un saneador HTML con lista permitida y revisar todos los puntos de render. | Medio | Reducir riesgo XSS en contenido del editor. |
| 4 | Mantener `.dev.vars` fuera de Git y revisar el historial por secretos antes de cualquier publicación. | Pequeño | El archivo no está ignorado actualmente. |
| 5 | Implementar persistencia de categorías o cambiar la interfaz para indicar que la edición es temporal. | Medio | Los botones aparentan guardar, pero no persisten. |
| 6 | Decidir si el estado/visibilidad/categoría se pueden editar y proporcionar controles; recalcular `word_count`. | Medio | Actualmente se cargan o envían valores, pero faltan controles y el contador persistido no se actualiza. |
| 7 | Probar y ajustar guardado concurrente, recuperación tras recarga y cambio de capítulos; decidir si cuatro capítulos fijos son el comportamiento deseado. | Medio | Evitar carreras de guardado y verificar experiencia completa. |
| 8 | Conservar formato al leer HTML de TipTap; ahora el Worker lo aplana a texto por párrafos para la respuesta de lectura. | Medio | El texto persiste, pero estilos y estructura pueden perderse en la vista lectora. |
| 9 | Revisar paquetes/recursos aparentemente no usados y la advertencia de memoización. | Pequeño | Reducir peso y ruido de mantenimiento, tras confirmar dependencias transitivas. |
| 10 | Ejecutar `npm run build` en un entorno donde se permitan sus artefactos y añadir pruebas de API/UI. | Medio | Esta revisión no ejecutó build ni pruebas por la restricción de escritura. |
| 11 | Completar memoria de requisitos, diagrama de datos, licencia y documentación de producción/secretos. | Medio | Facilitar defensa DAM, mantenimiento y entrega. |

## 13. No verificado / dudas

- No se consultó D1 remota ni se ejecutaron SQL contra D1 local. El esquema descrito procede únicamente de la exportación local fechada 17-11-2026; no se verificó que coincida con el estado remoto actual.
- No se abrió ni se copió contenido de `.env`, `.dev.vars` o las filas `INSERT` de los SQL. Solo se comprobó la existencia de `.env` y `.dev.vars` en la raíz, y se leyó la estructura `CREATE TABLE` de la exportación local.
- No se ejecutó `npm run build`, no se arrancó la aplicación y no se probó la interfaz en navegador durante esta auditoría.
- No se hizo `git fetch`; el estado de `origin/main` puede haber cambiado desde el último commit local.
- No se comprobó un despliegue real, dominio final, reglas de producción, binding remoto ni secretos configurados en Cloudflare.
- Dudas para decidir: ¿las historias deben ser privadas por autor o visibles por todos los usuarios locales? ¿Las categorías serán editables por administración? ¿La lectura debe preservar el formato enriquecido del editor? ¿Se mantendrá el límite fijo de cuatro capítulos?

---

**Registro de seguridad de esta revisión:** no se mostró ningún valor de contraseña, token, `.env`, `.dev.vars` ni dato de las filas SQL. No se hicieron escrituras, consultas ni migraciones en D1; no se hizo despliegue ni commit. La única escritura de la auditoría es este informe.
