# TaskTrkr

Gestor de tareas personal con tableros, listas y tarjetas al estilo kanban. Es una aplicación full-stack en un solo proyecto de Next.js: la interfaz, la lógica de servidor y el acceso a la base de datos viven en el mismo repositorio.

Cada usuario tiene sus propios tableros. No hay tableros compartidos ni roles.

## Índice

- [Funcionalidades](#funcionalidades)
- [Stack](#stack)
- [Puesta en marcha](#puesta-en-marcha)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Arquitectura](#arquitectura)
- [Backend](#backend)
  - [Modelo de datos](#modelo-de-datos)
  - [Autenticación y sesión](#autenticación-y-sesión)
  - [Autorización](#autorización)
  - [Server Actions](#server-actions)
  - [Resultados y errores](#resultados-y-errores)
  - [Lecturas](#lecturas)
  - [Route Handler del avatar](#route-handler-del-avatar)
  - [Orden y archivado](#orden-y-archivado)
  - [Revalidación](#revalidación)
- [Frontend](#frontend)
  - [Carga, errores y páginas no encontradas](#carga-errores-y-páginas-no-encontradas)
- [Cómo añadir una mutación](#cómo-añadir-una-mutación)
- [Despliegue](#despliegue)
- [Limitaciones conocidas](#limitaciones-conocidas)

## Funcionalidades

**Cuenta y perfil**

- Registro e inicio de sesión con email y contraseña (mínimo 6 caracteres). La sesión dura 7 días.
- Protección contra fuerza bruta: 5 intentos de inicio de sesión por cuenta cada 15 minutos.
- Perfil con nombre (hasta 50 caracteres), bio (hasta 160) y avatar. El email no se puede cambiar.
- El avatar admite JPG, PNG, WebP o GIF de hasta 8 MB. El navegador lo recorta a un cuadrado de 256×256 antes de subirlo. Sin imagen se muestra un avatar genérico.

**Tableros**

- Crear, renombrar, borrar y reordenar arrastrando, con ratón, pantalla táctil (mantener pulsado) o teclado (Espacio para coger y soltar, flechas para mover, Escape para cancelar).
- Cada tablero recibe una imagen de fondo fija, elegida a partir de su id.

**Listas y tarjetas**

- Crear, editar, borrar y reordenar listas y tarjetas arrastrando. Las tarjetas tienen título y descripción opcional.
- Marcar una tarjeta como hecha. Una tarjeta hecha muestra el botón para archivarla.
- Archivar listas y tarjetas sin perderlas. El panel «Archivados» permite restaurarlas en su posición original o eliminarlas para siempre.

**Búsqueda**

- En `/boards` busca tableros y abre el elegido. Dentro de un tablero busca listas y tarjetas activas, también por descripción, y al elegir un resultado se desplaza hasta él y lo resalta.
- Ignora mayúsculas y tildes. La tecla `/` enfoca el buscador, las flechas recorren los resultados y Enter selecciona.

## Stack

| Área | Tecnología |
| :--- | :--- |
| Framework | Next.js 16 (App Router, Turbopack), React 19 |
| Lenguaje | TypeScript en modo `strict` |
| Base de datos | PostgreSQL con Prisma 6 |
| Autenticación | Propia: JWT (`jsonwebtoken`) en cookie `httpOnly` y contraseñas con `bcrypt` |
| Estilos | Tailwind CSS 4 y animaciones propias en `app/globals.css` |
| Drag and drop | `@dnd-kit` |
| Calidad | ESLint con `eslint-config-next` |

## Puesta en marcha

**Requisitos:** Node.js 20.9 o superior y un servidor PostgreSQL.

1. Clona el repositorio e instala las dependencias:

   ```bash
   git clone git@github.com:Ricarddo96/TaskTrkr.git
   cd TaskTrkr
   npm install
   ```

2. Crea un archivo `.env` en la raíz. Git ignora todos los `.env*`.

   ```bash
   DATABASE_URL="postgresql://USUARIO:CONTRASEÑA@localhost:5432/NOMBRE_BD?schema=public"
   JWT_SECRET="una-cadena-larga-y-aleatoria"
   ```

   | Variable | Uso |
   | :--- | :--- |
   | `DATABASE_URL` | Conexión a PostgreSQL. Debe estar en `.env`, porque la CLI de Prisma no lee `.env.local`. |
   | `JWT_SECRET` | Firma de los tokens de sesión. Si cambia, se cierran todas las sesiones. También puede ir en `.env.local`. |

   Para generar un secreto:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Crea las tablas y genera el cliente de Prisma:

   ```bash
   npx prisma migrate deploy
   npx prisma generate
   ```

4. Arranca el servidor de desarrollo y abre <http://localhost:3000>:

   ```bash
   npm run dev
   ```

### Comandos

| Comando | Qué hace |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` | **Aplica las migraciones pendientes** a la base de datos de `DATABASE_URL`, genera el cliente de Prisma y compila. |
| `npm run start` | Sirve la compilación de producción. |
| `npm run lint` | Ejecuta ESLint. |
| `npx tsc --noEmit` | Comprueba los tipos. |
| `npx prisma migrate dev --name <nombre>` | Crea y aplica una migración tras editar `schema.prisma`. |
| `npx prisma studio` | Explora la base de datos en el navegador. |

Para compilar sin tocar la base de datos, usa `npx next build`.

## Estructura del proyecto

```text
.
├── app/
│   ├── actions/                  Server Actions: todas las mutaciones
│   │   ├── auth.ts               login, signup, logout
│   │   ├── boards.ts             tableros
│   │   ├── lists.ts              listas
│   │   ├── cards.ts              tarjetas
│   │   └── profile.ts            perfil y avatar
│   ├── api/profile/avatar/
│   │   └── route.ts              único Route Handler: sirve la imagen del avatar
│   ├── boards/
│   │   ├── page.tsx              /boards: tableros del usuario
│   │   ├── loading.tsx           esqueleto de /boards
│   │   └── [id]/
│   │       ├── page.tsx          /boards/:id: un tablero con sus listas y tarjetas
│   │       └── loading.tsx       esqueleto de un tablero
│   ├── login/page.tsx            /login
│   ├── signup/page.tsx           /signup
│   ├── components/
│   │   ├── auth/                 AuthForm, formulario de /login y /signup
│   │   ├── boards/               cuadrícula, drag and drop, archivados y contextos
│   │   ├── lists/                columnas, formularios y menú
│   │   ├── cards/                tarjetas, formularios y menú
│   │   ├── menu/                 ActionMenu, menú desplegable reutilizable
│   │   ├── profile/              Avatar y ProfileModal
│   │   ├── search/               NavSearch, buscador genérico
│   │   ├── Navbar.tsx
│   │   ├── PageBackground.tsx    fondo estático de esqueletos y pantallas de aviso
│   │   ├── Sidebar.tsx
│   │   └── StatusScreen.tsx      pantalla de aviso de error.tsx y not-found.tsx
│   ├── contexts/                 SidebarContext: barra lateral abierta o cerrada
│   ├── error.tsx                 pantalla de error inesperado
│   ├── not-found.tsx             pantalla de página no encontrada
│   ├── globals.css               Tailwind y animaciones
│   ├── layout.tsx                layout raíz, fuente Figtree y metadatos
│   └── page.tsx                  /: redirige a /boards o /login
├── lib/                          código de servidor compartido
│   ├── actionResult.ts           ActionResult, ActionError, runAction, requireText
│   ├── authUser.ts               sesión: leer, exigir, crear y borrar
│   ├── jwt.ts                    firma y verificación de tokens, duración de la sesión
│   ├── loginRateLimit.ts         límite de intentos de inicio de sesión
│   ├── ownership.ts              comprobación de propiedad de tableros, listas y tarjetas
│   ├── restoreList.ts            restauración de una lista dentro de una transacción
│   ├── profile.ts                lectura del perfil, límites y detección de imágenes
│   ├── boardBackgrounds.ts       elección del fondo de cada tablero
│   └── prisma.ts                 instancia única de PrismaClient
├── prisma/
│   ├── schema.prisma             modelo de datos
│   └── migrations/               historial de migraciones SQL
├── public/                       fuentes, iconos, imágenes y vídeo de fondo
├── changes.md                    explicación de los cambios recientes
├── .DEPLOY.md                    guía de despliegue paso a paso
└── AGENTS.md                     instrucciones para agentes de IA, generadas por Next.js
```

El alias `@/` apunta a la raíz del proyecto, por ejemplo `@/lib/prisma`.

### Rutas

| Ruta | Acceso | Comportamiento |
| :--- | :--- | :--- |
| `/` | Público | Redirige a `/boards` si hay sesión y a `/login` si no. |
| `/login`, `/signup` | Público | Redirigen a `/boards` si ya hay sesión. |
| `/boards` | Con sesión | Sin sesión redirige a `/login`. |
| `/boards/[id]` | Propietario | Sin sesión redirige a `/login`. Si el tablero no existe o es de otro usuario, muestra la página de no encontrado. |
| Cualquier otra | Público | Muestra la página de no encontrado con estado 404. |
| `/api/profile/avatar` | Con sesión | Devuelve la imagen del usuario actual. |

## Arquitectura

Cada tipo de operación tiene un único camino:

| Necesidad | Mecanismo |
| :--- | :--- |
| Leer datos para una página | Server Component que consulta Prisma directamente |
| Crear, modificar o borrar | Server Action en `app/actions/` |
| Servir algo que necesita una URL propia | Route Handler en `app/api/` |

No hay API REST interna: la única interfaz que consume el backend es la propia aplicación. Un Route Handler nuevo solo se justifica si hace falta una URL real, como un archivo, un webhook o un cliente externo.

```mermaid
flowchart LR
    subgraph Navegador
        UI[Client Components]
        IMG["img del avatar"]
    end
    subgraph Servidor
        PAGE[Server Components]
        ACT["Server Actions<br/>app/actions"]
        API["Route Handler<br/>/api/profile/avatar"]
        LIB["lib/<br/>sesión, propiedad, errores"]
    end
    DB[(PostgreSQL)]

    PAGE -- props --> UI
    UI -- llamada --> ACT
    ACT -- ActionResult --> UI
    ACT -. revalidatePath .-> PAGE
    IMG --> API
    PAGE --> LIB
    ACT --> LIB
    API --> LIB
    PAGE -- Prisma --> DB
    ACT -- Prisma --> DB
    API -- Prisma --> DB
```

## Backend

### Modelo de datos

```mermaid
erDiagram
    User ||--o{ Board : "posee"
    Board ||--o{ List : "contiene"
    List ||--o{ Card : "contiene"

    User {
        string id PK
        string email UK
        string password "hash bcrypt"
        string name "opcional"
        string bio "opcional"
        bytes avatar "opcional"
        string avatarType "opcional"
        datetime avatarUpdatedAt "opcional"
    }
    Board {
        string id PK
        string title
        string ownerId FK
        int order
    }
    List {
        string id PK
        string title
        string boardId FK
        int order
        boolean archived
        datetime archivedAt "opcional"
    }
    Card {
        string id PK
        string title
        string description "opcional"
        string listId FK
        int order
        boolean done
        boolean archived
        datetime archivedAt "opcional"
    }
    LoginAttempt {
        string key PK "SHA-256 del email"
        int count
        datetime expiresAt
    }
```

- Los ids son UUID y todos los modelos, salvo `LoginAttempt`, tienen además `createdAt` y `updatedAt`.
- `LoginAttempt` no se relaciona con `User`, porque también cuenta intentos con emails sin cuenta.
- Todas las relaciones borran en cascada: al eliminar un tablero desaparecen sus listas y tarjetas.
- El avatar se guarda en la propia base de datos, así que no hace falta un servicio de archivos.
- Hay índices en `Board(ownerId, order)`, `List(boardId, archived)`, `Card(listId, archived)` y `LoginAttempt(expiresAt)`.

| Migración | Contenido |
| :--- | :--- |
| `20251124142642_init_models` | Tablas `User`, `Board`, `List` y `Card` |
| `20261211120000_add_done_and_archived` | Tarjetas hechas; archivado de listas y tarjetas |
| `20261211130000_add_user_profile` | Bio y avatar |
| `20261211140000_add_board_order` | Orden de los tableros, inicializado por fecha de creación |
| `20261214120000_add_login_attempt` | Contador de intentos de inicio de sesión |

### Autenticación y sesión

1. `signup` guarda la contraseña como hash de bcrypt (coste 10). `login` la compara con ese hash y responde el mismo mensaje tanto si falla el email como la contraseña.
2. En ambos casos `createSession` firma un JWT con `userId` y `email`, válido 7 días, y lo guarda en la cookie `token`.
3. La cookie es `httpOnly`, `sameSite=lax` y, en producción, `secure`. JavaScript no puede leerla.
4. `logout` borra la cookie en el servidor y el cliente recarga la página en `/login`, lo que descarta también la caché en memoria.

Todo el manejo de la sesión pasa por `lib/authUser.ts`:

| Función | Dónde se usa | Sin sesión válida |
| :--- | :--- | :--- |
| `getSession()` | Cualquier código de servidor | Devuelve `null` |
| `requireSession()` | Server Actions | Lanza `ActionError` |
| `requirePageSession()` | Páginas privadas | Redirige a `/login` |
| `redirectIfAuthenticated()` | `/login` y `/signup` | Deja ver la página; con sesión redirige a `/boards` |
| `createSession()`, `deleteSession()` | Server Actions | Escriben o borran la cookie |

No hay middleware: cada página, acción y Route Handler comprueba la sesión por sí mismo.

#### Límite de intentos

`lib/loginRateLimit.ts` permite 5 intentos por cuenta cada 15 minutos. A partir del sexto, `login` responde cuántos minutos faltan sin llegar a comprobar la contraseña, aunque sea correcta.

- La ventana empieza en el primer intento y los intentos bloqueados no la alargan.
- Un inicio de sesión correcto pone el contador a cero.
- El intento se registra antes de comprobar la contraseña, así que enviar muchas peticiones a la vez no da intentos extra.
- El contador está en PostgreSQL y no en memoria, porque en Vercel cada petición puede llegar a una instancia distinta. Las ventanas caducadas se borran en el siguiente intento de cualquier usuario.
- Se cuenta por email y no por IP. Cambiar de IP no da más intentos, pero cualquiera puede bloquear temporalmente el inicio de sesión de una cuenta si conoce su email. Las sesiones ya abiertas no se ven afectadas.

### Autorización

Una Server Action se puede invocar con cualquier argumento, no solo desde los botones de la interfaz. Por eso ninguna se fía de los ids que recibe. `lib/ownership.ts` ofrece `requireOwnedBoard`, `requireOwnedList` y `requireOwnedCard`, que validan el id, exigen sesión y buscan el recurso filtrando por su propietario.

Un recurso ajeno y uno inexistente producen el mismo error, así que no se revela qué ids existen. Las operaciones que tocan dos recursos comprueban ambos: `reorderCard` valida la tarjeta y también la lista de destino.

Estas funciones están en `lib/` y no en `app/actions/` porque todo lo que exporta un archivo `"use server"` puede quedar expuesto al cliente.

### Server Actions

Todas devuelven `Promise<ActionResult>`. `updateProfile` devuelve además el perfil actualizado.

**`app/actions/auth.ts`**

| Acción | Descripción |
| :--- | :--- |
| `login(email, password)` | Aplica el límite de intentos, comprueba las credenciales y crea la sesión. |
| `signup(email, password)` | Valida la longitud de la contraseña y que el email esté libre, crea el usuario e inicia sesión. |
| `logout()` | Borra la cookie de sesión. |

**`app/actions/boards.ts`**

| Acción | Descripción |
| :--- | :--- |
| `createBoard(title)` | Crea un tablero al final. |
| `updateBoard(boardId, title)` | Cambia el título. |
| `deleteBoard(boardId)` | Borra el tablero con sus listas y tarjetas. |
| `reorderBoards(orderedIds)` | Recibe todos los ids del usuario en el orden nuevo. Los rechaza si falta, sobra o se repite alguno. |

**`app/actions/lists.ts`**

| Acción | Descripción |
| :--- | :--- |
| `createList(boardId, title)` | Crea una lista al final del tablero. |
| `updateList(listId, title)` | Cambia el título. |
| `deleteList(listId)` | Borra la lista y sus tarjetas. |
| `reorderList(listId, newIndex)` | Mueve la lista dentro de su tablero. |
| `archiveList(listId)` | Archiva la lista con sus tarjetas. |
| `restoreList(listId)` | La restaura en su posición original. |
| `deleteArchivedList(listId)` | Borrado definitivo. Solo acepta listas archivadas. |

**`app/actions/cards.ts`**

| Acción | Descripción |
| :--- | :--- |
| `createCard(listId, title, description)` | Crea una tarjeta al final de la lista. |
| `updateCard(cardId, title, description)` | Cambia título y descripción. Una descripción vacía la borra. |
| `deleteCard(cardId)` | Borra la tarjeta. |
| `reorderCard(cardId, newListId, newIndex)` | Mueve la tarjeta dentro de su lista o a otra lista del usuario. |
| `setCardDone(cardId, done)` | La marca como hecha o pendiente. |
| `archiveCard(cardId)` | La archiva. |
| `restoreCard(cardId)` | La restaura en su posición. Si su lista está archivada, restaura también la lista. |
| `deleteArchivedCard(cardId)` | Borrado definitivo. Solo acepta tarjetas archivadas. |

**`app/actions/profile.ts`**

| Acción | Descripción |
| :--- | :--- |
| `updateProfile(form)` | Recibe un `FormData` con los campos opcionales `name`, `bio`, `avatar` y `removeAvatar`. |

El servidor acepta avatares ya procesados de hasta 512 KB en JPG, PNG o WebP. Detecta el formato por los primeros bytes del archivo, no por el tipo que declara el navegador.

### Resultados y errores

En producción, Next.js oculta al cliente el mensaje de los errores que lanza una Server Action. Por eso los errores esperados se devuelven como datos:

```ts
type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };
```

Las acciones envuelven su código en `runAction(mensajeGenerico, fn)`, que distingue dos casos:

- **`ActionError`**: error esperado, como un título vacío. Su mensaje llega al usuario.
- **Cualquier otro error**: se registra en la consola del servidor y el usuario recibe el mensaje genérico.

El cliente comprueba `result.ok` y mantiene un `try/catch` para los fallos de red.

### Lecturas

Las páginas consultan Prisma en el servidor y pasan los datos como props:

- **`/boards`** carga en paralelo los tableros, las imágenes de fondo disponibles y el perfil. Si el token es válido pero el usuario ya no existe, redirige a `/login`.
- **`/boards/[id]`** carga el tablero con sus listas y tarjetas activas, comprueba el propietario y después carga los elementos archivados. Si no existe o es ajeno, llama a `notFound()`.

`getUserProfile` selecciona solo los campos que puede ver el cliente: nunca la contraseña ni los bytes del avatar.

### Route Handler del avatar

`GET /api/profile/avatar` devuelve la imagen del usuario con sesión, `401` si no hay sesión o `404` si no tiene avatar. Siempre es la del usuario actual: no acepta un id.

La respuesta se guarda un año en la caché privada del navegador. La URL incluye `?v=<fecha de actualización>`, así que al cambiar el avatar cambia la URL y se descarga de nuevo.

### Orden y archivado

La posición de tableros, listas y tarjetas se guarda en `order`, un entero que empieza en 0.

- **Reordenar listas o tarjetas** desplaza a los elementos intermedios y coloca el movido en su nuevo índice, todo en una transacción. La posición de origen se lee de la base de datos, no del cliente.
- **Reordenar tableros** reescribe `order` de todos los tableros del usuario.
- **Archivar** marca `archived`, conserva el `order` del elemento y sube una posición a los activos que estaban debajo.
- **Restaurar** hace hueco en la posición guardada, o al final si ya no hay tantos elementos activos.

Archivar una lista no marca sus tarjetas como archivadas: dejan de verse porque su lista está oculta.

### Revalidación

Tras escribir, las acciones de tableros, listas, tarjetas y perfil llaman a `revalidatePath` para que la página reciba los datos nuevos en la misma respuesta. Las de `auth.ts` no lo necesitan, porque después se navega a otra página. Otras cuatro no lo hacen a propósito:

| Acción | Motivo |
| :--- | :--- |
| `reorderBoards`, `reorderCard`, `setCardDone` | La interfaz ya muestra el cambio. Una respuesta lenta podría pisar otro cambio más reciente. |
| `archiveCard` | El cliente refresca al terminar la animación de salida de la tarjeta. |

## Frontend

Las páginas son Server Components. Los componentes interactivos llevan `"use client"`.

**Actualizaciones optimistas.** Al arrastrar o marcar una tarjeta, la interfaz cambia al instante y vuelve al estado anterior si la acción falla.

| Pieza | Responsabilidad |
| :--- | :--- |
| `AuthForm` | Formulario de email y contraseña de `/login` y `/signup`. Recibe los textos y la Server Action |
| `SortableBoardsGrid` | Cuadrícula de `/boards` y su drag and drop |
| `BoardWithDragDrop` | Estado local del tablero y drag and drop de listas y tarjetas |
| `BoardActionsContext` | Permite a listas y tarjetas modificar ese estado local |
| `BoardSearchContext` | Comparte el estado del tablero con el buscador de la barra superior |
| `SidebarContext` | Barra lateral abierta o cerrada |
| `ArchivedPanel` | Panel lateral de elementos archivados |
| `ActionMenu` | Menú de opciones de tableros, listas y tarjetas |
| `NavSearch` | Buscador genérico, usado por `BoardsSearch` y `CardSearch` |

La búsqueda se hace en el navegador sobre los datos ya cargados, sin peticiones al servidor.

### Carga, errores y páginas no encontradas

| Archivo | Cuándo aparece |
| :--- | :--- |
| `app/boards/loading.tsx` | Mientras el servidor carga `/boards`. |
| `app/boards/[id]/loading.tsx` | Mientras el servidor carga un tablero. |
| `app/error.tsx` | Si una página falla de forma inesperada. Permite reintentar. |
| `app/not-found.tsx` | Si la URL no existe, o el tablero no existe o es de otro usuario. |

Los errores de las Server Actions no llegan a `error.tsx`: se devuelven como `ActionResult` y los muestra cada formulario. El detalle está en [`changes.md`](changes.md).

### Fondos de tablero

Para añadir uno, copia una imagen PNG, JPG, WebP o AVIF en `public/img/boards_bg/`. Al cambiar el número de imágenes puede cambiar el fondo de tableros existentes.

## Cómo añadir una mutación

1. Añade la función al archivo de `app/actions/` que corresponda.
2. Envuelve el cuerpo en `runAction` con un mensaje genérico.
3. Valida los argumentos. Los tipos de TypeScript no se comprueban en tiempo de ejecución.
4. Obtén el recurso con `requireOwned*`, o usa `requireSession` si no hay recurso previo.
5. Escribe con Prisma, en una transacción si son varias operaciones dependientes.
6. Llama a `revalidatePath`, salvo que la interfaz sea optimista.

```ts
export async function updateList(listId: string, title: string): Promise<ActionResult> {
  return runAction("Error al actualizar la lista", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const list = await requireOwnedList(listId);
    await prisma.list.update({ where: { id: list.id }, data: { title: cleanTitle } });
    revalidatePath(`/boards/${list.boardId}`);
  });
}
```

Y en el componente cliente:

```ts
const result = await updateList(listId, title);
if (!result.ok) {
  setError(result.error);
  return;
}
```

## Despliegue

La aplicación está pensada para Vercel con una base de datos PostgreSQL gestionada, como Neon o Supabase. Solo necesita las variables `DATABASE_URL` y `JWT_SECRET`.

`npm run build` aplica las migraciones pendientes en cada despliegue. Si los despliegues de vista previa usan la misma `DATABASE_URL` que producción, también migrarán la base de datos de producción.

La guía completa está en [`.DEPLOY.md`](.DEPLOY.md).

## Limitaciones conocidas

**Errores pendientes**

- **Mover una tarjeta a otra lista puede no guardarse.** La tarjeta aparece en la lista nueva, pero vuelve a la anterior al recargar. `handleDragOver` la cambia de lista en pantalla antes de soltarla y `handleCardDragEnd`, en `BoardWithDragDrop.tsx`, ya no detecta el cambio.
- **Borrar una lista o tarjeta activa deja un hueco en `order`.** `deleteList` y `deleteCard` no recolocan las siguientes, y un reordenamiento posterior puede guardar una posición distinta de la que se ve.

**Fuera del alcance actual**

- No hay tableros compartidos, recuperación de contraseña ni verificación de email.
- El límite de inicio de sesión es por cuenta: no frena a quien prueba una misma contraseña en muchas cuentas. El registro no tiene límite.
- Cerrar sesión borra la cookie, pero un token copiado antes sigue siendo válido hasta que caduca.
- Las listas y tarjetas no se pueden arrastrar con el teclado; los tableros sí.
- No hay tests automatizados en el repositorio.
- `UpdateCardButton`, `DeleteCardButton`, `EditListButton` y `DeleteListButton` no se usan: los sustituyó `ActionMenu`.
