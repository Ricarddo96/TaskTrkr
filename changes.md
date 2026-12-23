# Cambios

Este documento recoge todos los cambios hechos sobre el commit `5d3b4c5`: por qué se hizo cada uno, cómo, y qué lugar ocupa en la arquitectura. El [`README.md`](README.md) describe cómo es el proyecto ahora; este archivo explica cómo se llegó hasta ahí.

## Índice

- [Resumen](#resumen)
- [La arquitectura resultante](#la-arquitectura-resultante)
- [1. Un solo camino para cada operación](#1-un-solo-camino-para-cada-operación)
- [2. Comprobar la sesión en el servidor](#2-comprobar-la-sesión-en-el-servidor)
- [3. Páginas de carga, error y no encontrado](#3-páginas-de-carga-error-y-no-encontrado)
- [4. Límite de intentos de inicio de sesión](#4-límite-de-intentos-de-inicio-de-sesión)
- [5. Autenticación sin código duplicado](#5-autenticación-sin-código-duplicado)
- [6. Documentación](#6-documentación)
- [7. Etiquetas de tarjetas y listas](#7-etiquetas-de-tarjetas-y-listas)
- [8. Filtro por etiqueta](#8-filtro-por-etiqueta)
- [9. Etiquetas de tableros](#9-etiquetas-de-tableros)
- [10. Paleta de colores](#10-paleta-de-colores)
- [11. Tests con Vitest](#11-tests-con-vitest)
- [12. Tableros colaborativos](#12-tableros-colaborativos)
- [Errores corregidos](#errores-corregidos)
- [Cómo se comprobó](#cómo-se-comprobó)
- [Qué hacer al actualizar](#qué-hacer-al-actualizar)
- [Pendiente](#pendiente)
- [Guía de deploy](#guía-de-deploy)

## Resumen

| Tema | Antes | Ahora |
| :--- | :--- | :--- |
| Modificar datos | Route Handlers para tableros, perfil y cuenta; Server Actions para listas y tarjetas | Server Actions para todo |
| Archivos de rutas en `app/api/` | 8 | 1, el avatar |
| Permisos | Comprobación repetida en cada operación | Tres funciones en `lib/ownership.ts` |
| Errores esperados | Se lanzaban o se respondían como JSON, según el caso | Siempre `{ ok: false, error }` |
| Sesión en `/login` y `/signup` | El navegador llamaba a `/api/boards` y mostraba una carga | El servidor redirige antes de mostrar nada |
| Carga, error y 404 | Pantallas por defecto de Next.js | Pantallas propias |
| Fuerza bruta | Sin límite | 5 intentos por cuenta cada 15 minutos |
| Formularios de acceso | Dos copias casi idénticas | Un solo `AuthForm` |
| Etiquetas | No había | Etiquetas por tablero para tarjetas y listas, y etiquetas del usuario para sus tableros |
| Filtro por etiqueta | No había | En el buscador. Oculta también las tarjetas, listas o tableros que no coinciden |
| Colores de las etiquetas | No había | 10 tonos sacados de los fondos de la app, legibles y distinguibles entre sí |
| Tests en el repositorio | Ninguno | Vitest: 328 tests en tres proyectos (`unit` 100, `ui` 98 y `db` 130) |
| Tableros de varias personas | Un tablero era solo de su propietario | Miembros con rol (Editor o Solo lectura), invitaciones por usuario o por enlace, visibilidad para amigos |
| Cambios de otros usuarios | Había que recargar | Se ven en vivo (Server-Sent Events) sin pisar lo que el usuario está haciendo |

## La arquitectura resultante

Todos los cambios siguen la misma idea: **cada responsabilidad está en un solo sitio**.

```mermaid
flowchart TD
    subgraph app["app/ · interfaz y puntos de entrada"]
        PAGES["Páginas<br/>leen datos"]
        SPECIAL["loading · error · not-found<br/>cuando la página no está lista o falla"]
        COMP["Componentes cliente<br/>AuthForm, tableros, listas, tarjetas"]
        ACTIONS["app/actions<br/>modifican datos"]
        AVATAR["api/profile/avatar<br/>sirve una imagen"]
    end
    subgraph lib["lib/ · reglas compartidas del servidor"]
        SESSION["authUser + jwt<br/>¿quién es?"]
        OWNER["ownership<br/>¿es suyo?"]
        RATE["loginRateLimit<br/>¿le quedan intentos?"]
        RESULT["actionResult<br/>¿cómo se responde?"]
        LABELS["labels<br/>¿color y nombre válidos?"]
    end
    DB[(PostgreSQL)]

    PAGES --> COMP
    PAGES -.-> SPECIAL
    COMP --> ACTIONS
    COMP --> AVATAR
    PAGES --> SESSION
    AVATAR --> SESSION
    ACTIONS --> SESSION
    ACTIONS --> OWNER
    ACTIONS --> RATE
    ACTIONS --> RESULT
    ACTIONS --> LABELS
    COMP --> LABELS
    OWNER --> SESSION
    PAGES --> DB
    ACTIONS --> DB
    AVATAR --> DB
    OWNER --> DB
    RATE --> DB
```

Un ejemplo completo, renombrar una lista:

1. `ListFormUpdate` llama a `updateList(listId, title)` como si fuera una función normal. Next.js hace la petición.
2. `runAction` envuelve la operación para que cualquier error acabe en un `ActionResult`.
3. `requireText` valida el título.
4. `requireOwnedList` comprueba la sesión y que la lista sea del usuario.
5. Prisma guarda el cambio.
6. `revalidatePath` hace que la respuesta incluya la página actualizada.
7. El formulario recibe `{ ok: true }` y se cierra, o `{ ok: false, error }` y muestra el mensaje.

## 1. Un solo camino para cada operación

### Por qué

El backend mezclaba dos estilos. Tableros, perfil y cuenta usaban Route Handlers con `fetch`; listas y tarjetas usaban Server Actions. El reparto dependía de la funcionalidad, no de una necesidad técnica, y obligaba a mantener dos formas de autenticar, validar y tratar errores.

El único cliente de ese backend es la propia aplicación, así que la capa REST solo añadía URLs, JSON y códigos de estado.

La regla ahora es:

| Necesidad | Solución |
| :--- | :--- |
| Leer datos para una página | Server Component con Prisma |
| Crear, modificar o borrar | Server Action |
| Servir algo que necesita una URL propia | Route Handler |

El avatar es el único caso del tercer tipo: un `<img>` necesita una URL y conviene que el navegador guarde la imagen en caché.

### Cómo, paso a paso

**Paso 1. Una respuesta común (`lib/actionResult.ts`).** En producción, Next.js oculta al navegador el mensaje de los errores que lanza una Server Action. Un «El título es requerido» lanzado con `throw` llegaba como un texto genérico. Por eso los errores esperados ahora se devuelven:

```ts
type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };
```

`runAction` se encarga de la conversión. Si el código lanza `ActionError`, su mensaje llega al usuario. Cualquier otro error se registra en el servidor y el usuario recibe un mensaje genérico.

**Paso 2. Una sola forma de leer la sesión (`lib/authUser.ts`).** La lectura de la cookie `token` estaba copiada en las rutas de tableros y en las páginas. Ahora todo parte de `getSession()`:

- `requireSession()` para acciones: sin sesión, devuelve un error al formulario.
- `requirePageSession()` para páginas: sin sesión, redirige a `/login`.

**Paso 3. Una sola forma de comprobar permisos (`lib/ownership.ts`).** `requireOwnedBoard`, `requireOwnedList` y `requireOwnedCard` buscan el recurso filtrando por su propietario. Si no existe o es de otro usuario, el error es el mismo.

Están en `lib/` y no en `app/actions/` por seguridad: lo que exporta un archivo `"use server"` puede quedar expuesto al navegador.

**Paso 4. Mover las rutas a acciones.**

| Ruta eliminada | Sustituta |
| :--- | :--- |
| `POST /api/boards` | `createBoard` |
| `PATCH /api/boards/[id]` | `updateBoard` |
| `DELETE /api/boards/[id]` | `deleteBoard` |
| `PUT /api/boards/reorder` | `reorderBoards` |
| `POST /api/login`, `/api/signup`, `/api/logout` | `login`, `signup`, `logout` |
| `PATCH /api/profile` | `updateProfile` |
| `GET /api/boards` | Ninguna. Solo servía para comprobar la sesión desde el navegador |
| `GET /api/profile` | Ninguna. No la usaba nadie |

También desapareció `lib/auth.ts`, que solo llamaba a `/api/logout`. Esa llamada está ahora en `Navbar`.

**Paso 5. Reescribir listas y tarjetas con las mismas piezas.** Ya eran Server Actions, pero repetían la comprobación de permisos y lanzaban los errores. Así cambió `updateList`:

```ts
// Antes (resumido)
export async function updateList(listId: string, title: string) {
  try {
    if (!title || title.trim() === "") throw new Error("El título es requerido");
    const authUser = await getAuthenticatedUser();
    const list = await prisma.list.findUnique({ where: { id: listId }, include: { board: true } });
    if (!list) throw new Error("No se ha encontrado esta lista");
    if (list.board.ownerId !== authUser.userId) throw new Error("No tienes permiso...");
    return await prisma.list.update({ where: { id: listId }, data: { title: title.trim() } });
  } catch (error) {
    console.error("Error al actualizar la lista:", error);
    throw error;
  }
}

// Ahora
export async function updateList(listId: string, title: string): Promise<ActionResult> {
  return runAction("Error al actualizar la lista", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const list = await requireOwnedList(listId);
    await prisma.list.update({ where: { id: list.id }, data: { title: cleanTitle } });
    revalidatePath(`/boards/${list.boardId}`);
  });
}
```

Dos detalles más:

- `reorderList` ya no recibe el tablero ni la posición de origen. Los lee de la base de datos, que es la fuente fiable.
- Restaurar una tarjeta cuya lista está archivada ocurre ahora en una sola transacción, gracias a `lib/restoreList.ts`. Antes eran dos, y un fallo intermedio podía dejar la lista restaurada y la tarjeta no.

**Paso 6. Adaptar los componentes.** Cada `fetch` pasó a ser una llamada a la acción. Los componentes comprueban `result.ok` y conservan el `try/catch` para los fallos de red.

**Paso 7. Refrescar desde el servidor.** Antes cada componente llamaba a `router.refresh()` después de guardar, lo que suponía otra petición. Ahora la acción llama a `revalidatePath` y los datos nuevos llegan en la misma respuesta.

Cuatro acciones no lo hacen a propósito:

- `reorderBoards`, `reorderCard` y `setCardDone`: la pantalla ya muestra el cambio, y una respuesta lenta podría pisar otro más reciente.
- `archiveCard`: la tarjeta desaparecería antes de terminar su animación. `DraggableCard` refresca al acabar, y es el único `router.refresh()` que queda.

### Cómo encaja

Esta es la base de lo demás. El límite de intentos es un `ActionError` más, `AuthForm` puede servir para dos acciones porque ambas devuelven `ActionResult`, y `error.tsx` queda reservado para lo inesperado.

## 2. Comprobar la sesión en el servidor

### Por qué

Al abrir `/login` o `/signup`, el navegador descargaba la página, mostraba una carga, llamaba a `/api/boards` y, según la respuesta, enseñaba el formulario o redirigía. Todo el mundo veía esa carga, aunque no tuviera sesión, y además se consultaban los tableros solo para saber si había alguien conectado.

### Cómo, paso a paso

1. `page.tsx` era un componente cliente. Se separó la parte interactiva y la página pasó a ejecutarse en el servidor.
2. La página llama a `redirectIfAuthenticated()` antes de devolver el formulario:

   ```tsx
   export default async function LoginPage() {
     await redirectIfAuthenticated();
     return <AuthForm ... />;
   }
   ```

3. Se eliminaron el estado `checkingAuth`, la pantalla de carga y sus estilos.
4. `/`, `/boards` y `/boards/[id]` pasaron a usar las mismas funciones de sesión.

`redirectIfAuthenticated` comprueba también que el usuario siga existiendo. Si no lo hiciera, alguien con un token válido y la cuenta borrada entraría en un bucle: `/login` lo enviaría a `/boards` y `/boards` de vuelta a `/login`.

### Cómo encaja

Las páginas deciden quién puede entrar y los componentes cliente solo se ocupan de la interacción. No hay middleware: cada punto de entrada comprueba la sesión con `lib/authUser.ts`.

## 3. Páginas de carga, error y no encontrado

### Por qué

No había ninguna. Al abrir un tablero no pasaba nada en pantalla hasta que terminaban las consultas, y los fallos y las URLs erróneas mostraban las pantallas por defecto de Next.js.

### Cómo, paso a paso

Next.js reserva nombres de archivo para estos casos:

| Archivo | Cuándo aparece | Qué muestra |
| :--- | :--- | :--- |
| `app/boards/loading.tsx` | `/boards` está cargando | Esqueleto de la cuadrícula |
| `app/boards/[id]/loading.tsx` | Un tablero está cargando | Esqueleto de listas y tarjetas |
| `app/error.tsx` | Una página falla de forma inesperada | Aviso con «Reintentar» |
| `app/not-found.tsx` | La URL o el tablero no existen, o el tablero es ajeno | Aviso con enlace a los tableros |

1. **Piezas comunes.** `StatusScreen` es el panel de aviso que comparten el error y el 404. `PageBackground` es su fondo y el del esqueleto de `/boards`: la misma imagen que se ve antes de que arranque el vídeo.
2. **Esqueletos.** Repiten las medidas de la página real para que el contenido no salte. Hay dos porque un `loading.tsx` también cubre las rutas de sus subcarpetas: sin el segundo, al abrir un tablero se vería la cuadrícula.
3. **Error.** «Reintentar» llama a `retry()`, que vuelve a pedir los datos al servidor. El código que se muestra es el `digest` del error y aparece también en los logs del servidor, junto al mensaje completo que el navegador no recibe.
4. **No encontrado.** `/boards/[id]` llama ahora a `notFound()` en vez de redirigir a `/boards` sin explicación. El mensaje es el mismo para un tablero inexistente y uno ajeno, así que probar ids no revela nada.

### Qué no se añadió

- **`global-error.tsx`**: solo cubriría fallos del layout raíz, que únicamente carga la fuente y los estilos.
- **Carga en `/login` y `/signup`**: hacen como mucho una consulta rápida y solo se vería un parpadeo.

### Cómo encaja

Hay tres tipos de problema y cada uno tiene su salida:

| Problema | Quién responde |
| :--- | :--- |
| El usuario envía algo no válido | `ActionError`, y lo muestra el formulario |
| Lo que pide no existe o no es suyo | `notFound()` en páginas, `ActionError` en acciones |
| Algo falla sin esperarlo | `error.tsx` en páginas, mensaje genérico de `runAction` en acciones |

Una URL desconocida responde con estado 404. Un tablero no encontrado puede responder 200, porque el esqueleto ya ha empezado a enviarse. No afecta al usuario.

## 4. Límite de intentos de inicio de sesión

### Por qué

Se podían probar contraseñas sin límite. Ahora cada cuenta admite 5 intentos cada 15 minutos.

### Decisiones

| Decisión | Motivo |
| :--- | :--- |
| Guardar el contador en PostgreSQL | En Vercel cada petición puede llegar a una instancia distinta, que no comparte memoria con las demás |
| Contar por email, no por IP | Cambiar de IP no da más intentos |
| Guardar un hash del email | Tamaño fijo, y no se almacenan los emails que alguien pruebe |
| Contar antes de comprobar la contraseña | Si se contara después, muchas peticiones a la vez pasarían antes de que subiera el contador |
| Contar también emails sin cuenta | El bloqueo no revela qué emails están registrados |

### Cómo, paso a paso

1. Se añadió el modelo `LoginAttempt` (`key`, `count`, `expiresAt`) con la migración `20261214120000_add_login_attempt`.
2. `lib/loginRateLimit.ts` ofrece dos funciones. `consumeLoginAttempt` borra las ventanas caducadas, suma un intento y lanza `ActionError` si es el sexto o posterior. `clearLoginAttempts` pone el contador a cero.
3. `login` las usa así:

   ```text
   validar los datos
     → consumeLoginAttempt    bloqueado: indica los minutos que faltan
     → comparar la contraseña incorrecta: el intento ya está contado
     → clearLoginAttempts
     → createSession
   ```

La ventana empieza en el primer intento y los bloqueados no la alargan. El sexto intento se rechaza aunque la contraseña sea correcta.

### Inconvenientes

- Quien conozca el email de alguien puede bloquear su inicio de sesión durante un máximo de 15 minutos cada vez. Las sesiones abiertas siguen funcionando.
- No frena a quien prueba una misma contraseña en muchas cuentas. Para eso haría falta un segundo límite por IP.

### Cómo encaja

Es una regla de servidor más dentro de `lib/`. La interfaz no cambió: el bloqueo llega como cualquier otro `{ ok: false, error }`.

## 5. Autenticación sin código duplicado

### Por qué

Con el backend ya unificado quedaban copias en la autenticación:

| Qué se repetía | Ahora |
| :--- | :--- |
| La pantalla de `/login` y `/signup`: estado, envío, errores y diseño | `AuthForm` en `app/components/auth/` |
| La validación básica de email y contraseña | `parseCredentials` en `app/actions/auth.ts` |
| La comprobación de `JWT_SECRET` al firmar y al verificar | `getSecret` en `lib/jwt.ts` |
| La duración de 7 días, escrita en el token y en la cookie | `SESSION_MAX_AGE` en `lib/jwt.ts` |

### Cómo, paso a paso

1. **Comparar.** Entre las dos pantallas solo cambiaban los textos, el enlace a la otra y la acción que llamaban.
2. **Convertir las diferencias en props.** `AuthForm` recibe `title`, `submitLabel`, `pendingLabel`, `action` y `alternative`.
3. **Configurar desde la página.** `/login` y `/signup` le pasan sus textos y su Server Action.
4. **Extraer la validación.** `parseCredentials` exige dos textos no vacíos. Recorta los espacios del email, pero no los de la contraseña.
5. **Unificar el token.** Token y cookie usan la misma constante, así que no pueden acabar con duraciones distintas.

### Qué se dejó separado

- **La parte central de `login` y `signup`.** Una limita intentos y compara contraseñas; la otra crea un usuario. Unirlas solo añadiría condiciones.
- **`requireSession` y `requirePageSession`.** Comparten `getSession`, pero reaccionan distinto cuando no hay sesión.
- **La longitud mínima de la contraseña.** Solo se exige al registrarse. Si aumenta algún día, las cuentas antiguas podrán seguir entrando.

### Cómo encaja

```text
/login o /signup (servidor)
  ├─ redirectIfAuthenticated()      con sesión, va a /boards
  └─ AuthForm (cliente)             envía email y contraseña
       └─ login o signup (Server Action)
            ├─ parseCredentials()   validación común
            ├─ lo propio de cada una
            └─ createSession()      firma el token y guarda la cookie
```

| Quiero cambiar | Archivo |
| :--- | :--- |
| El diseño de ambas pantallas | `app/components/auth/AuthForm.tsx` |
| Los textos de una de ellas | `app/login/page.tsx` o `app/signup/page.tsx` |
| Las reglas de acceso o registro | `app/actions/auth.ts` |
| La duración de la sesión | `lib/jwt.ts` |
| El límite de intentos | `lib/loginRateLimit.ts` |

## 6. Documentación

El `README.md` se reescribió entero. El anterior conservaba la plantilla de `create-next-app` y describía cosas que el proyecto no tiene: tableros colaborativos, NextAuth, Docker y Next.js 15. El nuevo documenta las funcionalidades, la puesta en marcha, la estructura y el backend tal como están en el código.

`AGENTS.md` no forma parte de este trabajo: lo genera `next dev`.

## 7. Etiquetas de tarjetas y listas

### Por qué

No había forma de clasificar el trabajo: una tarjeta urgente y una que podía esperar se veían igual. Las etiquetas de color, como en Trello, resuelven eso sin añadir campos nuevos a cada tarjeta.

### Modelo de datos

| Modelo | Campos | Para qué |
| :--- | :--- | :--- |
| `Label` | `boardId`, `name?`, `color`, `order` | Las etiquetas de un tablero |
| `CardLabel` | `cardId`, `labelId`, `createdAt` | Qué etiquetas tiene cada tarjeta |
| `ListLabel` | `listId`, `labelId`, `createdAt` | Qué etiquetas tiene cada lista |

Migraciones: `20261217140000_add_labels` y `20261217150000_add_list_labels`. Solo crean tablas nuevas.

| Decisión | Motivo |
| :--- | :--- |
| Las etiquetas pertenecen al tablero | Como en Trello: cada tablero tiene su propio vocabulario y todas sus tarjetas lo comparten |
| Tarjetas y listas usan las mismas etiquetas | Un solo conjunto que crear, editar y filtrar |
| Tablas intermedias explícitas, con `createdAt` | Las etiquetas se muestran en el orden en que se pusieron. El índice por `labelId` sirve para buscar todo lo que lleva una etiqueta |
| `color` es una clave de texto (`"pine"`), no un enum ni un hex | La paleta puede cambiar sin tocar el tipo de la columna. Los valores se validan en `lib/labels.ts` |
| El nombre es opcional | Una etiqueta puede ser solo un color |
| Máximo 50 por tablero | Evita abusos sin limitar el uso normal |
| Borrado en cascada en todas las relaciones | Al borrar un tablero, una lista, una tarjeta o una etiqueta no quedan asignaciones huérfanas |

`prisma format` realineó los espacios de todo `schema.prisma` al añadir los modelos. Fuera de los modelos nuevos, ese diff es solo de espacios.

### Cómo, paso a paso

**Paso 1. Reglas comunes (`lib/labels.ts`).** Este archivo tiene la paleta y la validación. No depende del servidor, así que también lo usan los componentes para pintar los colores.

- `requireLabelColor` rechaza cualquier clave que no sea de la paleta. Usa `Object.hasOwn`, así que valores como `"toString"` o `"__proto__"` tampoco pasan.
- `normalizeLabelName` recorta los espacios, guarda un nombre vacío como `null` y limita la longitud a 50 caracteres.
- `toLabelData` convierte una fila de la base de datos en lo que recibe el cliente. Un color desconocido se sustituye por el de reserva.
- `requireIdList` valida las listas de ids que envían las acciones de reordenar.

**Paso 2. Permisos.** `requireOwnedLabel` se añadió a `lib/ownership.ts`, con el mismo patrón que las demás funciones de ese archivo.

**Paso 3. Server Actions (`app/actions/labels.ts`).**

| Acción | Qué hace | Revalida |
| :--- | :--- | :--- |
| `createLabel(boardId, name, color, assignTo?)` | Crea la etiqueta al final. Con `assignTo` (tarjeta o lista) además la asigna | Sí |
| `updateLabel(labelId, name, color)` | Cambia nombre y color | Sí |
| `deleteLabel(labelId)` | La borra y, en cascada, sus asignaciones | Sí |
| `reorderLabels(boardId, orderedIds)` | Recibe el orden completo y renumera `order` en una sola consulta | No |
| `setCardLabel` / `setListLabel` | Pone o quita una etiqueta | No |

Tres detalles:

- **`createLabel` bloquea la fila del tablero** (`FOR NO KEY UPDATE`) mientras cuenta y calcula el orden. Sin el bloqueo, varias creaciones a la vez podían saltarse el límite o repetir posición.
- **Crear y asignar ocurre en la misma transacción.** Con dos acciones separadas, la revalidación de la primera podía llegar después de la asignación optimista y deshacerla en pantalla.
- **`setCardLabel` y `setListLabel` son idempotentes.** Asignar algo que ya está asignado, o quitar algo que no está, no falla. Comprueban además que la etiqueta sea del mismo tablero que la tarjeta o la lista.

**Paso 4. Mover tarjetas entre tableros.** `reorderCard` acepta cualquier lista del usuario. Si el tablero de destino es otro, ahora borra las etiquetas de la tarjeta en la misma transacción, porque las del tablero anterior no existen en el nuevo.

**Paso 5. Cargar las etiquetas en la página.** `/boards/[id]` lee las etiquetas del tablero y, de cada lista y tarjeta, solo los ids de sus etiquetas (`labelIds`). `LabelsProvider` guarda las etiquetas en el cliente, con cambios inmediatos que se sustituyen por los del servidor cada vez que la página se revalida.

**Paso 6. Interfaz.**

| Pieza | Qué hace |
| :--- | :--- |
| `LabelChip` | Pinta una etiqueta. Sin nombre, en las tarjetas es una barra de color con nombre accesible |
| `AssignedLabels` | Las etiquetas de una tarjeta, lista o tablero. Ignora ids de etiquetas ya borradas |
| `LabelPicker` | El selector: marcar y desmarcar, buscar, crear, editar y borrar |
| Opción «Etiquetas» en `CardMenu` y `ListMenu` | Abre el selector, con el nuevo `TagIcon` de `ActionMenu` |

El selector no se pinta dentro de la tarjeta o la lista, sino en `BoardWithDragDrop`. Las tarjetas y listas lo abren con `openLabelPicker` de `BoardActionsContext`. Así sigue abierto aunque el filtro oculte el elemento y no está dentro de ningún elemento que se pueda arrastrar (ver [Errores corregidos](#errores-corregidos)).

`LabelPicker` es genérico: recibe las acciones como props (`toggleLocal`, `persist`, `create`, `update`, `remove`) y lee las etiquetas de `LabelsContext`. El mismo componente sirve para tarjetas, listas y tableros.

### Cómo encaja

Asignar una etiqueta a una tarjeta:

1. `CardMenu` llama a `openLabelPicker({ kind: "card", id })`.
2. `BoardWithDragDrop` pinta `LabelPicker` con los `labelIds` actuales de esa tarjeta.
3. Al marcar una etiqueta, `toggleCardLabel` la añade a la tarjeta en pantalla.
4. `setCardLabel` la guarda, envuelta en `trackChange` porque no revalida.
5. Si el servidor responde con un error, la llamada contraria deshace el cambio y el selector muestra el mensaje.

## 8. Filtro por etiqueta

### Por qué

Con etiquetas, la pregunta natural es «enséñame solo lo urgente». El buscador ya existía, así que el filtro se añadió ahí en vez de crear un control nuevo.

### Reglas

Son las mismas en el tablero y en los resultados del buscador. Están en un solo archivo, `app/components/labels/labelFilter.ts`:

| Caso | Resultado |
| :--- | :--- |
| La lista tiene alguna etiqueta marcada | Se ve entera, con todas sus tarjetas |
| La lista no la tiene | Solo se ven sus tarjetas con alguna etiqueta marcada |
| La lista no coincide y ninguna de sus tarjetas tampoco | Se oculta |
| Varias etiquetas marcadas | Basta con tener una (O, no Y) |

### Cómo, paso a paso

1. **Estado compartido.** Las etiquetas marcadas viven en `LabelsContext` (`filterIds`), porque las usan el buscador del Navbar y el tablero, que están en partes distintas de la página. Una etiqueta borrada deja de filtrar sola. El provider se monta con `key={board.id}`, así que el filtro no pasa de un tablero a otro.
2. **Buscador genérico.** `NavSearch` acepta una prop opcional `filter`, que pinta chips de color en la cabecera del desplegable. Cada resultado indica sus etiquetas con `tags`, o con `filterTags` si se filtra por más que eso (una tarjeta coincide también por las etiquetas de su lista). Con el filtro activo no hace falta escribir, el límite de resultados pasa de 8 a 50 y unos puntos de color en el campo recuerdan que hay un filtro aunque el desplegable esté cerrado. El botón × limpia texto y filtro.
3. **`useLabelSearchFilter`** construye esa prop a partir de `LabelsContext`. Lo usan los dos buscadores.
4. **Tablero.** `DroppableBoard` pinta solo las listas y tarjetas que coinciden, con una barra «Mostrando solo…» y el botón «Quitar filtro». Si no coincide nada, muestra un estado vacío.

Arrastrar sigue funcionando con elementos ocultos: el estado completo sigue en `BoardWithDragDrop` y las posiciones se calculan sobre todas las tarjetas, así que las ocultas conservan su sitio.

## 9. Etiquetas de tableros

### Por qué

Con muchos tableros, la página `/boards` también necesitaba una forma de agruparlos (trabajo, casa, ideas...). Estas etiquetas no pueden ser las de la sección 7, porque aquellas pertenecen a un tablero concreto.

### Modelo de datos

| Modelo | Campos | Para qué |
| :--- | :--- | :--- |
| `UserLabel` | `userId`, `name?`, `color`, `order` | Las etiquetas del usuario para sus tableros |
| `BoardUserLabel` | `boardId`, `labelId`, `createdAt` | Qué etiquetas tiene cada tablero |

Migración: `20261217160000_add_user_labels_and_palette`, que también cambia los colores (ver [sección 10](#10-paleta-de-colores)). Mismas reglas que las etiquetas de tablero: nombre opcional, máximo 50 por usuario y borrado en cascada (al borrar el usuario, el tablero o la etiqueta).

### Cómo, paso a paso

1. **Server Actions (`app/actions/userLabels.ts`):** `createUserLabel(name, color, boardId?)`, `updateUserLabel`, `deleteUserLabel`, `reorderUserLabels` y `setBoardLabel`. Siguen el mismo diseño que las de la sección 7. Para el límite y el orden bloquean la fila del usuario en lugar de la del tablero, y revalidan `/boards`.
2. **Permisos:** `requireOwnedUserLabel` en `lib/ownership.ts`.
3. **Estado compartido (`BoardTilesContext`).** El orden y las etiquetas de los tableros los usan la grid, el buscador y el selector, así que pasaron a un provider. `SortableBoardsGrid` y `BoardsSearch` dejaron de recibir los tableros por props. El provider también pinta el selector, fuera de cada tarjeta de tablero.
4. **Interfaz.** Cada tablero muestra sus etiquetas arriba a la izquierda. `BoardMenu` tiene la opción «Etiquetas» solo cuando existe el provider, es decir, en `/boards`. El filtro del buscador oculta los tableros que no coinciden.
5. **Reordenar con filtro.** Los índices se calculan sobre todos los tableros, no solo los visibles, y `reorderBoards` sigue recibiendo el orden completo.

### Cómo encaja

| Página | Etiquetas de | Provider de etiquetas | Estado de los elementos | Selector pintado por |
| :--- | :--- | :--- | :--- | :--- |
| `/boards/[id]` | El tablero (`Label`) | `LabelsProvider` | `BoardWithDragDrop` | `BoardWithDragDrop` |
| `/boards` | El usuario (`UserLabel`) | `LabelsProvider` | `BoardTilesProvider` | `BoardTilesProvider` |

`LabelsProvider`, `LabelPicker`, `LabelChip`, `AssignedLabels`, `labelFilter` y `useLabelSearchFilter` son los mismos en las dos páginas.

## 10. Paleta de colores

### Por qué

La primera paleta usaba colores saturados al estilo Trello, que chocaban con la interfaz gris y translúcida y con los fondos de paisajes alpinos.

### Cómo, paso a paso

1. **Colores de los fondos.** Se extrajeron los colores dominantes de las 5 imágenes de `public/img/boards_bg` y del póster del vídeo de `/boards`.
2. **Selección.** Se eligieron 10 tonos apagados de esos paisajes, con la luminosidad suficiente para que el texto oscuro de los chips se lea bien.
3. **Comprobación.** Cada color debe tener un contraste de al menos 4,5:1 con el texto de los chips (`gray-900`, nivel AA de WCAG); todos superan 6,3:1. Además, cada par debe estar a una distancia ΔE76 de al menos 20, para que se distingan de un vistazo. Un test unitario comprueba ambas cosas.

| Clave | Nombre | Hex | Inspirado en | Sustituye a |
| :--- | :--- | :--- | :--- | :--- |
| `pine` | Pino | `#7fa68b` | Bosques de pinos | `green` |
| `meadow` | Pradera | `#a3b46a` | Prados | `lime` |
| `sand` | Arena | `#e3d6ae` | Fachadas color crema | `yellow` |
| `amber` | Ámbar | `#dfa25e` | Luz cálida | `orange` |
| `terracotta` | Terracota | `#d08b74` | Tejados de teja | `red` |
| `alpenglow` | Arrebol | `#cf9fae` | Nubes al atardecer | `pink` |
| `heather` | Brezo | `#b497c8` | Brezo de montaña | `purple` |
| `lake` | Lago | `#7b9cd0` | Cielo y lagos | `blue` |
| `glacier` | Glaciar | `#a2d6df` | Hielo y nieve | `sky` |
| `stone` | Piedra | `#a9a6a0` | Roca | `black` |

4. **Datos existentes.** La migración `20261217160000_add_user_labels_and_palette` cambia cada clave antigua de `Label` por su equivalente. Las claves nuevas no coinciden con ninguna antigua, así que ejecutarla otra vez no cambia nada.

`DEFAULT_LABEL_COLOR` (`pine`) es el color que se propone al crear una etiqueta. `FALLBACK_LABEL_COLOR` (`stone`) se usa si en la base de datos aparece una clave que ya no existe.

## 11. Tests con Vitest

### Por qué

Hasta ahora las pruebas eran temporales y no quedaban en el repositorio. Con un sistema que combina cambios inmediatos en pantalla, filtros y concurrencia en el servidor, conviene poder repetirlas tras cada cambio.

### Estructura

| Proyecto | Carpeta | Entorno | Qué comprueba |
| :--- | :--- | :--- | :--- |
| `unit` | `tests/unit/` | Node | Paleta (contraste y distancia), validación y reglas del filtro |
| `ui` | `tests/ui/` | jsdom | Las páginas `/boards/[id]` y `/boards` renderizadas con React y las Server Actions sustituidas por stubs |
| `db` | `tests/db/` | Node | Las Server Actions reales contra la base de datos de `DATABASE_URL` |

| Script | Qué ejecuta |
| :--- | :--- |
| `npm test` | `unit` y `ui`. No necesita base de datos |
| `npm run test:watch` | Lo mismo, repitiéndose al guardar |
| `npm run test:db` | `db`, un archivo cada vez |
| `npm run test:all` | Todo |

### Cómo funciona

- **Configuración (`vitest.config.mts`).** El alias `@` apunta a la raíz del proyecto, como en `tsconfig.json`. El JSX se compila con esbuild, así que no hace falta el plugin de React.
- **Tests de interfaz.** `tests/ui/helpers/actions.ts` sustituye las Server Actions por funciones que registran sus llamadas (`calls`) y cuya respuesta decide cada test (`impl`). Así se prueban los errores del servidor y de red, o las respuestas lentas. `next/navigation`, `next/link` y `next/image` también se sustituyen, porque necesitan el runtime de Next.js. `tests/setup/ui.ts` añade las APIs del navegador que jsdom no tiene y limpia el DOM después de cada test.
- **Tests de base de datos.** Solo se sustituyen la sesión (`lib/authUser`, que lee cookies) y `revalidatePath`. Todo lo demás es el código real con Prisma. `tests/db/helpers.ts` crea usuarios temporales y los borra al terminar, junto con todo lo que crearon.
- **Versiones.** Se fijaron Vitest 3.2 y jsdom 26, versiones estables y conocidas, en lugar de Vitest 5 y una versión de jsdom publicada pocos días antes.
- **Un archivo de base de datos cada vez.** Vitest no permite configurar esto en un solo proyecto, así que lo indican los scripts con `--no-file-parallelism`.

### Cómo encaja

| Quiero cambiar | Archivo |
| :--- | :--- |
| Los colores disponibles | `lib/labels.ts` (y `npm test` comprueba que sigan siendo legibles y distintos) |
| Los límites o la validación | `lib/labels.ts` |
| Las reglas del filtro | `app/components/labels/labelFilter.ts` |
| El selector | `app/components/labels/LabelPicker.tsx` |
| Qué hace el servidor con las etiquetas de tablero | `app/actions/labels.ts` |
| Qué hace el servidor con las etiquetas de tableros | `app/actions/userLabels.ts` |

## 12. Tableros colaborativos

### Por qué

Un tablero solo lo veía y editaba su propietario (`Board.ownerId`). Ahora puede compartirse con otras personas, cada una con un rol, y los cambios de unos se ven en la pantalla de los demás sin recargar. Se hizo en seis pasos, cada uno con sus tests, de modo que el sistema fuera usable al terminar cada uno.

### Modelo de datos

Dos migraciones nuevas: `20261222100000_add_board_collaboration` y `20261222120000_add_board_event`. La visibilidad `Workspace` depende además de `Friendship`, de la migración `20261221104043_add_friendship`.

| Modelo | Qué guarda |
| :--- | :--- |
| `Board.visibility` | `Private` (por defecto: solo propietario y miembros) o `Workspace` (además, los amigos aceptados del propietario, en solo lectura) |
| `BoardMembership` | Un usuario en un tablero ajeno: `role` (`Editor` o `Viewer`), `invitedById`, `invitedAt` y `joinedAt`. **`joinedAt = null` es una invitación pendiente y no da acceso.** Rechazar, salir o expulsar es borrar la fila |
| `BoardInvite` | Enlace de invitación: solo el **hash SHA-256** del token, rol, caducidad, `maxUses`/`uses` y `revokedAt`. Dos `CHECK` impiden `maxUses <= 0` y más usos que el límite |
| `BoardEvent` | Registro de cambios para el tiempo real: `boardId`, `type`, `actorId` y un `id` autoincremental que hace de cursor |

El propietario **no** tiene fila en `BoardMembership`: su acceso sale de `ownerId`. Por eso los roles de la tabla son solo Editor y Viewer, y no se puede ser propietario de dos formas distintas. Hay un único propietario y no se puede transferir (ver `TODO.md`).

### Permisos

`lib/ownership.ts` es la **única fuente** de las reglas de acceso:

- `boardAccessWhere(userId)`: los tableros que un usuario puede ver. Los usan la página, la lista de compartidos y las funciones de abajo, para que nunca se contradigan.
- `getBoardAccess` devuelve el tablero, el rol (`owner`, `editor`, `viewer`) y si es miembro aceptado. `requireBoardAccess`, `requireListAccess`, `requireCardAccess` y `requireLabelAccess` exigen un rol mínimo.
- Sin acceso se responde lo mismo que si el id no existiera (`Tablero no encontrado` o 404), para no revelar qué ids existen. Con acceso insuficiente: `No tienes permiso para hacer esto`.
- `requireOwnedBoard` y `requireOwnedUserLabel` se mantienen para lo que solo hace el propietario. Se eliminaron `requireOwnedList`, `requireOwnedCard` y `requireOwnedLabel`, que ya no usaba nadie.

| Acción | Rol mínimo |
| :--- | :--- |
| Renombrar o borrar el tablero, miembros, invitaciones, enlaces, visibilidad | Propietario |
| Listas, tarjetas, etiquetas, fondo, archivar, restaurar y borrar (también definitivamente) | Editor |
| `reorderCard` | Editor en la tarjeta **y** en la lista de destino |
| Etiquetas personales de `/boards` sobre un tablero | Viewer (no cambian nada del tablero) |
| Aceptar, rechazar, salir, usar un enlace | Cada usuario, por sí mismo |

### Páginas

- **`/boards/[id]`** comprueba el acceso con `getBoardAccess`, calcula el rol y lo pasa al cliente con `BoardRoleContext`. Un viewer ve las listas y tarjetas, pero no puede arrastrar (`useSortable({ disabled })` y sin listeners), ni tiene menús, botones de añadir, fondo, ni archivo. Quien no es propietario ve «Compartido por X» y, si solo lee, «Solo lectura». La seguridad real está en las acciones; esto solo evita botones que fallarían.
- **`/boards`** añade «Invitaciones» (aceptar o rechazar) y «Compartidos conmigo» (tableros de otros con su rol). Esta última sale de `getSharedBoards`, que usa `boardAccessWhere`. Un aviso en la barra lateral (enlace con contador y punto en los botones de menú) indica las invitaciones pendientes.
- **`/invite/[token]`** enseña quién invita y con qué rol, y se une con un botón: abrir el enlace no tiene efectos. Sin sesión no revela nada del tablero; un enlace no válido da un mensaje genérico.
- Quien solo ve el tablero por la visibilidad `Workspace` no ve la lista de miembros. La búsqueda de `/boards` solo afecta a los tableros propios.

### Miembros e invitaciones

`app/actions/boardMembers.ts`, con el panel `MembersPanel` en la barra lateral del tablero (reutiliza `SidePanel` y `PersonCard`, extraída de `FriendsPanel` a `app/components/people/`):

- **Propietario:** busca por email exacto (reutiliza `searchUserByEmail`, con su límite de búsquedas) e invita con un rol; cambia roles; quita miembros o cancela invitaciones; cambia la visibilidad; crea enlaces (1, 7 o 30 días) y los revoca.
- **Miembro:** ve a los demás y puede salir del tablero.
- **El invitado responde en `/boards`**, no en el panel: sin acceso todavía no puede abrir el tablero.
- **Enlaces:** el token en claro solo se muestra al crearlo. Usarlo es idempotente para propietario y miembros (no gasta un uso), nunca baja el rol de un miembro y, si había una invitación pendiente, queda con el rol más amplio de los dos. El último uso es seguro con dos personas a la vez (`FOR NO KEY UPDATE` sobre el enlace). Caducado, revocado, agotado, inexistente o bloqueado dan **el mismo mensaje**, y los intentos están limitados (20 cada 15 minutos).
- Un bloqueo en cualquier sentido impide invitar. Máximo 50 miembros e invitaciones por tablero (límite blando).

### Tiempo real

Funciona en serverless (Vercel), donde dos peticiones pueden caer en instancias distintas, así que **no hay estado en memoria**:

```mermaid
flowchart LR
    A["Acción del servidor<br/>(escritura correcta)"] -->|publishBoardEvent| T[("BoardEvent")]
    T -->|consulta cada 1,5 s| R["GET /api/boards/:id/events<br/>(SSE, ≤ 50 s)"]
    R -->|"event: board"| H["useBoardEvents"]
    H -->|markChanged| S["BoardSync"]
    S -->|"cuando el usuario está libre"| F["router.refresh()"]
```

- **`lib/boardEvents.ts`:** `publishBoardEvent` anota qué cambió y quién (nunca lanza: si falla, el cambio ya está hecho) y limpia de vez en cuando lo anterior a una hora. Todas las acciones que modifican un tablero lo llaman; lo que falla o no cambia nada no publica.
- **La ruta** exige sesión (401) y acceso (404). El cursor sale de `Last-Event-ID`, de `?after=` o del último evento. Envía `ready` con el cursor, un evento `board` por fila nueva y un latido cada 15 s; vuelve a comprobar el acceso cada 10 s y, si se pierde, envía `revoked` y cierra. Termina a los 50 s (`maxDuration = 60`) y el navegador reconecta con `Last-Event-ID`, sin perder ni repetir eventos.
- **Un evento solo dice que algo cambió**, no los datos: cada cliente los vuelve a pedir con sus propios permisos. Los eventos del propio usuario se ignoran.

**`router.refresh()` en cada evento rompía la experiencia.** La primera versión del hook refrescaba con un retardo de 250 ms, y eso pisaba lo que el usuario hacía: `BoardWithDragDrop` aplicaba cada dato nuevo del servidor con `setBoardData(board)`, de modo que un refresco podía deshacer un arrastre en curso o un cambio optimista cuya acción aún no se había guardado (mover tarjetas, marcarlas, etiquetas: ninguna revalida a propósito). Como la respuesta se calculó antes de ese cambio, la tarjeta volvía a su sitio. Se arregló con **`BoardSync`** (`app/components/boards/boardSync.ts`, sin React para poder probarla con temporizadores simulados):

1. No se pide un refresco mientras hay actividad local (arrastre, acciones sin terminar, animación de salida) ni mientras hay otro en curso.
2. Los datos del servidor solo se aplican si ninguna actividad empezó o terminó desde que se pidieron; si no, se descartan y se vuelven a pedir al quedar libre.
3. Los avisos seguidos se agrupan en un solo refresco, y los datos idénticos al estado actual no vuelven a pintarse.

Un cambio remoto que llega durante un arrastre se ve justo después de soltar.

### Cómo encaja

| Quiero cambiar | Archivo |
| :--- | :--- |
| Quién puede ver o hacer qué | `lib/ownership.ts` (y la tabla de arriba para las acciones) |
| Miembros, invitaciones, enlaces, visibilidad | `app/actions/boardMembers.ts`, `lib/boardMembers.ts` |
| El panel de miembros | `app/components/members/MembersPanel.tsx` |
| Invitaciones y tableros compartidos de `/boards` | `PendingInvitations.tsx`, `SharedBoardsGrid.tsx`, `lib/sharedBoards.ts` |
| Qué ve un viewer | `BoardRoleContext.tsx` y los componentes de listas y tarjetas |
| Qué eventos se publican | `lib/boardEvents.ts` y la llamada a `publishBoardEvent` de cada acción |
| La conexión en vivo | `app/api/boards/[id]/events/route.ts` y `lib/boardEvents.ts` |
| Cuándo se aplican los cambios de otros | `boardSync.ts`, `useBoardEvents.ts` y `BoardWithDragDrop.tsx` |

### Problemas que se encontraron al hacerlo

| Problema | Causa | Solución |
| :--- | :--- | :--- |
| Un refresco remoto deshacía arrastres y cambios sin guardar | Los datos del servidor se aplicaban siempre | `BoardSync` (arriba) |
| Un refresco que no avisaba de terminar bloqueaba todos los siguientes | No había reintento al caducar la guarda | `run()` reprograma al caducar a los 15 s |
| Al cambiar de tablero, el hook usaba el cursor del anterior | El cursor se guardaba una sola vez | Se guarda junto al id del tablero |
| Una promesa de Prisma dentro de un `setTimeout` no se ejecutaba | Son perezosas: solo corren al esperarlas | Se esperan (en un test) |
| La ruta de eventos daba 500 en un servidor de desarrollo ya abierto | Su cliente de Prisma se creó antes de `prisma generate` | Reiniciar el servidor tras generar el cliente |

## Errores corregidos

| Error | Causa | Solución |
| :--- | :--- | :--- |
| **Seguridad:** un usuario podía mover una tarjeta suya a la lista de otro y alterar su orden | `reorderCard` comprobaba la tarjeta, pero no la lista de destino | Comprueba ambas con `lib/ownership.ts` |
| `/boards/[id]` mostraba un error sin sesión | La función de sesión lanzaba un error y la redirección no llegaba a ejecutarse | `requirePageSession` redirige a `/login` |
| Se podían crear cuentas con contraseñas de menos de 6 caracteres | Solo lo comprobaba el navegador | Lo comprueba `signup` |
| No se podía borrar la descripción de una tarjeta | Un texto vacío se convertía en `undefined`, que Prisma ignora | Se guarda `null` |
| Los mensajes de error de acceso salían en verde | El color dependía de que el texto incluyera la palabra «Error» | Siempre en rojo |

En el sistema de etiquetas se encontraron y corrigieron estos errores en la revisión, antes de publicarlo:

| Error | Causa | Solución |
| :--- | :--- | :--- |
| El selector se cerraba solo al quitar la etiqueta por la que se filtraba | El selector estaba dentro de la tarjeta o lista, y el filtro la ocultaba | Lo pinta la página (`BoardWithDragDrop` o `BoardTilesProvider`) |
| Mover el ratón al hacer clic en el selector de una lista podía empezar a arrastrar la lista | Los eventos de React atraviesan los portales y llegaban al elemento arrastrable | El selector detiene `pointerdown` y ya no está dentro de la lista |
| Al volver atrás no se veían las etiquetas recién puestas | `setCardLabel`, `setListLabel` y `setBoardLabel` no revalidan, y la caché del router guardaba la página anterior | Se envuelven en `trackChange` (`useRefreshOnLeave`) |
| Un fallo de red mostraba «Failed to fetch» | Se enseñaba el mensaje técnico del error | Mensaje genérico; el detalle queda en la consola |
| La etiqueta creada desde una tarjeta podía desaparecer de ella | La revalidación de `createLabel` podía llegar después de la asignación optimista | Crear y asignar en la misma transacción (`assignTo`) |
| Una tarjeta movida a otro tablero conservaría etiquetas que allí no existen | `reorderCard` no tenía en cuenta las etiquetas | Las borra si cambia el tablero |

## Cómo se comprobó

### Secciones 1 a 6

Se compiló la aplicación en modo producción y se recorrió con un navegador real contra una base de datos temporal. La batería final tiene 67 comprobaciones y todas pasan. Cubre cuenta, tableros, listas, tarjetas, archivado, perfil, carga, errores y límite de intentos.

Algunas situaciones se provocaron a propósito:

- **Mover una tarjeta a una lista ajena**, modificando la petición. En el código original funcionaba; ahora se rechaza.
- **30 contraseñas a la vez.** Exactamente 5 llegaron a comprobarse.
- **Base de datos bloqueada**, para ver los esqueletos, y **una tabla ausente**, para ver la página de error y recuperarse con «Reintentar».

La comprobación de tipos no da errores. ESLint muestra los mismos 5 errores que había antes de empezar. Estas pruebas fueron temporales y no están en el repositorio.

### Secciones 7 a 11

Los 95 tests de Vitest pasan:

| Proyecto | Tests | Algunos casos |
| :--- | ---: | :--- |
| `unit` | 23 | Contraste y distancia de cada color, colores antiguos ya no válidos, `"toString"` como color, reglas del filtro |
| `ui` | 40 | Asignar, error del servidor y de red con vuelta atrás, dos clics rápidos, crear, editar y borrar, filtro con varias etiquetas, datos revalidados, elemento borrado con el selector abierto, cambio de tablero, límite de 50 |
| `db` | 32 | Permisos entre usuarios, límite y orden con 20 creaciones a la vez, crear y asignar como una sola operación, idempotencia, cascadas, archivar y restaurar, mover tarjetas entre tableros, revalidación |

Para comprobar que los tests de regresión sirven, se quitó a propósito la protección de `pointerdown` del selector y su test falló; después se restauró.

### Sección 12

Los 328 tests de Vitest pasan (`npm run test:all`):

| Proyecto | Tests | Algunos casos |
| :--- | ---: | :--- |
| `unit` | 100 | Orden de roles, `BoardSync` (agrupar avisos, esperar a la actividad, un refresco a la vez, datos obsoletos) |
| `ui` | 98 | Controles que ve cada rol, panel de miembros e invitaciones, aviso de invitaciones, el hook con un `EventSource` falso, datos del servidor que no deben pisar una acción optimista |
| `db` | 130 | Restricciones de las tablas, matriz de roles contra acciones reales, invitar, aceptar, rechazar, salir, enlaces (caducado, revocado, agotado, dos personas a la vez, límite de intentos), un evento por acción, la ruta SSE y su flujo (reanudar, revocar, latido, cierre) |

Para comprobar que los nuevos tests sirven, se volvió a poner a propósito la aplicación incondicional de los datos del servidor y tres tests de interfaz fallaron; después se restauró.

Además se renderizaron las páginas reales contra la base de datos con usuarios temporales (propietario, miembro, invitado, amigo y desconocido) y se comprobó el flujo SSE a través de Next.js: el evento llega medio segundo después de insertarlo, el miembro expulsado recibe `revoked` y su reconexión recibe un 404. Los arrastres reales no se pueden simular en jsdom y se probaron a mano.

La comprobación de tipos no da errores y ESLint sigue mostrando los mismos 5 errores de antes (`setState` dentro de un efecto, en formularios y `BoardWithDragDrop`).

La comprobación de tipos no da errores y ESLint sigue mostrando los mismos 5 errores de antes, en archivos que no se tocaron. Tras el deploy se revisó todo a mano en la aplicación publicada.

## Qué hacer al actualizar

**En local**, con el servidor de desarrollo parado:

```bash
npx prisma migrate deploy
npx prisma generate
npm run dev
```

Sin la tabla `LoginAttempt` falla cualquier inicio de sesión.

Las etiquetas añaden tres migraciones: `20261217140000_add_labels`, `20261217150000_add_list_labels` y `20261217160000_add_user_labels_and_palette`. La última también cambia los colores de las etiquetas que ya existan. Si `prisma generate` falla con `EPERM`, es que el servidor de desarrollo tiene el motor de Prisma abierto: páralo y repite.

Los tableros colaborativos añaden dos migraciones: `20261222100000_add_board_collaboration` y `20261222120000_add_board_event`. **Reinicia el servidor de desarrollo después de `prisma generate`**: uno que ya estuviera abierto conserva el cliente antiguo y la ruta de eventos falla con un 500.

Para los tests:

```bash
npm install
npm test          # no necesita base de datos
npm run test:db   # usa DATABASE_URL
```

> `npm run test:db` escribe en la base de datos de `DATABASE_URL`. Crea usuarios `@example.test` y los borra al terminar, pero conviene usar la base de datos local o una de pruebas, nunca la de producción.

**En producción** no hay que hacer nada especial: `npm run build` aplica las migraciones y genera el cliente (los tableros existentes quedan como `Private` y solo de su propietario). No hay variables de entorno nuevas y las sesiones abiertas siguen siendo válidas. Vitest es una dependencia de desarrollo y no forma parte del build.

## Pendiente

Estos dos errores ya existían y no se han corregido:

1. **Mover una tarjeta a otra lista puede no guardarse.** Se ve en la lista nueva, pero vuelve a la anterior al recargar. `handleDragOver` la cambia de lista en pantalla antes de soltarla, y `handleCardDragEnd` cree que no se ha movido. Está en `BoardWithDragDrop.tsx`.
2. **Borrar una lista o tarjeta activa deja un hueco en el orden.** Un movimiento posterior puede guardar una posición distinta de la que se ve. Se detectó leyendo `deleteList` y `deleteCard`; no se ha reproducido.

Limitaciones conocidas del sistema de etiquetas:

1. **El filtro no se guarda.** Se pierde al recargar la página; no está en la URL ni en el navegador.
2. **Con un filtro activo, lo nuevo puede desaparecer de la vista.** Una tarjeta nueva sin etiquetas, o una que se suelta en una lista que no coincide, se oculta al instante. Sigue en el tablero.
3. **Una recarga completa durante un cambio de etiqueta** puede mostrar la etiqueta sin asignar hasta la siguiente recarga, aunque se haya guardado bien. Marcar una tarjeta como hecha tiene el mismo comportamiento.
4. **Escape en el formulario de crear o editar** cierra todo el selector en vez de volver a la lista.
5. **Los chips del filtro no se alcanzan con Tab** desde el buscador; solo funcionan con el ratón.
6. **`reorderLabels` y `reorderUserLabels` no tienen interfaz todavía.** Las etiquetas aparecen en el orden en que se crearon.
7. **Reordenar tableros con un filtro activo no tiene test automático**, porque el arrastre no funciona en jsdom. Usa la misma lógica que el tablero.

Lo que queda por hacer en los tableros colaborativos (correo externo, transferir la propiedad, tiempo real en `/boards`, pausar la conexión con la pestaña oculta...) está en [`TODO.md`](TODO.md).

El resto de limitaciones está en el [`README.md`](README.md#limitaciones-conocidas).

---

## Guía de deploy

> Contenido trasladado desde el antiguo `DEPLOY.md`: guía paso a paso para publicar la app con Neon y Vercel.

Esta guía te explica **cada paso** para publicar tu app en internet. Si nunca has desplegado nada, está pensada para ti: incluye el **qué**, el **cómo** y el **por qué** de cada acción.

---

#### 📖 ¿Qué vamos a hacer y por qué?

Cuando ejecutas `npm run dev` en tu PC, tu app corre en `localhost:3000`. Eso solo existe en tu ordenador. **Deploy** significa poner esa misma app en servidores que están en internet 24/7, para que cualquiera pueda acceder con una URL.

Tu app necesita **dos cosas en la nube**:

1. **Un servidor que ejecute el código** (Next.js, tus API routes, etc.) → Lo haremos con **Vercel**.
2. **Una base de datos PostgreSQL** (usuarios, tableros, listas, tarjetas) → La harás con **Neon** o **Supabase**.

**¿Por qué no usar tu PostgreSQL local?** Porque tu PC no está siempre encendido ni accesible desde internet. Neon/Supabase mantienen la BD en sus servidores para que esté siempre disponible.

---

#### ✅ Antes de empezar: Lo que necesitas tener

- [ ] **Cuenta en GitHub** → [github.com](https://github.com) (si no tienes, créala).
- [ ] **Node.js instalado** → (ya lo tienes si el proyecto corre localmente).
- [ ] **Tu proyecto funcionando en local** → `npm run dev` y todo OK.
- [ ] **Git instalado** → Si usas `git` en la terminal, lo tienes.
- [ ] **30-45 minutos** sin interrupciones.

---

### PARTE 0: Conceptos que verás durante el deploy

| Término | Significado sencillo |
|---------|----------------------|
| **Deploy** | Subir tu app a un servidor para que esté disponible en internet. |
| **Repositorio (repo)** | Carpeta de tu proyecto alojada en GitHub. |
| **Variable de entorno** | Datos sensibles (contraseñas, URLs) que no van en el código por seguridad. |
| **Connection string** | URL que contiene usuario, contraseña y dirección de tu base de datos. |
| **Migración** | Script que crea o modifica tablas en la base de datos. |
| **Build** | Proceso que compila tu código para que pueda ejecutarse en producción. |

---

### PARTE 1: Crear la base de datos en la nube

#### ¿Por qué esta parte?

Tu app usa Prisma para conectarse a PostgreSQL. En local, la BD está en `localhost:5432`. En producción, necesitas una BD en internet. **Neon** y **Supabase** ofrecen PostgreSQL gratuito y compatible con Prisma.

Elegimos **Neon** por su sencillez. Si prefieres Supabase, hay una sección alternativa al final de esta parte.

---

#### 1.1 Entrar en Neon

1. Abre el navegador y ve a **[neon.tech](https://neon.tech)**.
2. Haz clic en **"Sign up"** (arriba a la derecha).
3. Elige **"Sign up with GitHub"**. Esto conecta tu cuenta de GitHub con Neon.
4. Si GitHub te pide permiso, acepta. Neon solo necesita acceso básico para identificar tu cuenta.

**Por qué GitHub:** Es rápido y evita crear otra contraseña. Vercel también usará GitHub, así que todo queda unificado.

---

#### 1.2 Crear un proyecto en Neon

1. Una vez dentro, verás el dashboard de Neon.
2. Haz clic en **"New Project"** (o "Create a project").
3. Rellena:
   - **Project name:** `tasktrkr` (o el que prefieras).
   - **Region:** Elige la más cercana a ti (ej: `Europe (Frankfurt)` si estás en España).
4. Haz clic en **"Create project"**.

**Por qué elegir región:** Cuanto más cerca esté el servidor, menos latencia tendrán las peticiones a la base de datos.

---

#### 1.3 Obtener la Connection String

1. Tras crear el proyecto, Neon te mostrará un panel con la base de datos.
2. Busca la sección **"Connection string"** o **"Connection details"**.
3. Verás algo como:
   ```
   postgresql://neondb_owner:XXXXXXXXXXXXXXXX@ep-XXXX-XXXX.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```
4. Haz clic en **"Copy"** para copiarla al portapapeles.
5. **Guárdala en un bloc de notas temporal** (la vas a usar varias veces). No la compartas ni la subas a GitHub.

**Qué es cada parte de la URL:**
- `postgresql://` → Protocolo de PostgreSQL.
- `neondb_owner` → Usuario de la BD.
- `XXXXXXXXXXXXXXXX` → Contraseña (Neon la genera automáticamente).
- `ep-XXXX.eu-central-1.aws.neon.tech` → Dirección del servidor.
- `neondb` → Nombre de la base de datos.
- `?sslmode=require` → Conexión cifrada (obligatorio en producción).

---

#### 1.4 (Opcional pero recomendado) Usar Connection Pooler

Vercel ejecuta tu app en modo **serverless**: cada petición puede usar una conexión distinta a la BD. Las bases de datos tienen un límite de conexiones simultáneas. El **Connection Pooler** agrupa las conexiones para no superar ese límite.

1. En el dashboard de Neon, busca **"Connection pooling"** o **"Pooled connection"**.
2. Si ves una URL que incluye `-pooler` en el host (ej: `ep-xxx-pooler.region.aws.neon.tech`), usa esa en lugar de la normal.
3. O en la sección de conexiones, cambia el modo a **"Pooled"** y copia esa URL.

**Si no encuentras el pooler:** No pasa nada. Usa la URL normal. Si más adelante ves errores de "too many connections", entonces cambias a la URL con pooler.

---

#### 1.5 Alternativa: Supabase

Si prefieres usar Supabase:

1. Ve a **[supabase.com](https://supabase.com)** y crea una cuenta.
2. **New project** → Nombre, contraseña de la BD (guárdala) y región.
3. Espera unos minutos a que se cree el proyecto.
4. Ve a **Project Settings** (icono de engranaje) → **Database**.
5. Busca **"Connection string"** → pestaña **"URI"**.
6. Copia la URL. Debe incluir tu contraseña. Si dice `[YOUR-PASSWORD]`, sustituye eso por la contraseña que elegiste al crear el proyecto.
7. Para Vercel, es mejor usar el **Connection pooler**: en la misma pantalla busca "Connection pooling" o el puerto **6543** y usa esa URL.

---

### PARTE 2: Aplicar migraciones a la base de datos en la nube

#### ¿Qué son las migraciones y por qué hay que ejecutarlas?

Las migraciones son archivos (en `prisma/migrations/`) que describen la estructura de tus tablas: User, Board, List, Card. En local, ya ejecutaste `prisma migrate dev` y las tablas existen en tu PostgreSQL local.

La base de datos de Neon/Supabase está **vacía**. No tiene tablas. Debes decirle a Prisma que cree las mismas tablas allí. El comando `prisma migrate deploy` hace exactamente eso: aplica las migraciones pendientes a la BD que indique `DATABASE_URL`.

---

#### 2.1 Configurar la URL de la BD de producción

Necesitamos que Prisma use la URL de Neon cuando ejecutemos el comando de migración. La forma más sencilla es **temporalmente** cambiar tu archivo `.env`:

1. Abre el archivo `.env` que tienes en la raíz del proyecto (donde está `DATABASE_URL` con tu PostgreSQL local).
2. **Guarda una copia** del contenido actual en un bloc de notas (lo restaurarás después).
3. **Sustituye** la línea `DATABASE_URL=...` por la URL de Neon que copiaste. Debe quedar así (con tu URL real):

   ```env
   DATABASE_URL="postgresql://neondb_owner:XXXXXXXX@ep-XXXX.eu-central-1.aws.neon.tech/neondb?sslmode=require"
   JWT_SECRET="tu_jwt_secret_actual"
   ```

4. Guarda el archivo `.env`.

**Importante:** El archivo `.env` está en `.gitignore`, así que **nunca** se sube a GitHub. Tus credenciales están seguras.

**Por qué cambiar temporalmente:** Prisma lee siempre de `.env`. Al poner ahí la URL de Neon, el siguiente comando usará esa base de datos. Después del paso 2.2, volverás a poner tu `DATABASE_URL` local para seguir desarrollando.

---

#### 2.2 Ejecutar las migraciones

1. Con el `.env` ya actualizado con la URL de Neon (paso 2.1), abre la terminal en la raíz del proyecto.
2. Ejecuta:

   ```bash
   npx prisma migrate deploy
   ```

   Prisma leerá `DATABASE_URL` del archivo `.env` y aplicará las migraciones a la base de datos de Neon.

3. Deberías ver algo como:
   ```
   Applying migration `20251124142642_init_models`
   The following migration(s) have been applied:
   migrations/
   └── 20251124142642_init_models/
       └── migration.sql
   All migrations have been successfully applied.
   ```

**Si ves un error:**
- `Can't reach database server` → Revisa que la URL sea correcta y que incluya `?sslmode=require`.
- `Migration X failed` → Copia el mensaje completo y búscalo en internet o revisa que la URL apunte a la BD correcta.

4. **Importante:** Cuando termines, vuelve a abrir `.env` y restaura tu `DATABASE_URL` local (la de tu PostgreSQL en localhost). Así seguirás desarrollando contra tu base de datos local. La URL de Neon solo la necesitas para el deploy; en Vercel la configurarás como variable de entorno.

---

#### 2.3 Verificar que las tablas existen (opcional)

Si quieres confirmar que todo salió bien **antes** de restaurar tu `.env` local:

1. Con la URL de Neon todavía en tu `.env`, ejecuta en la terminal:
   ```bash
   npx prisma studio
   ```
2. Se abrirá una ventana del navegador en `http://localhost:5555`.
3. En el panel izquierdo deberías ver: **User**, **Board**, **List**, **Card**.
4. Cierra Prisma Studio con `Ctrl+C` en la terminal.
5. Luego restaura tu `DATABASE_URL` local en `.env` como indicamos en el paso 2.2.

**Por qué verificar:** Te da confianza de que las tablas existen en Neon antes de conectar la app en Vercel. Si prefieres ir directo al deploy, puedes saltarte este paso.

---

### PARTE 3: Subir el código a GitHub

#### ¿Por qué GitHub?

Vercel se conecta a tu repositorio de GitHub. Cada vez que haces `git push`, Vercel puede detectar los cambios y hacer un nuevo deploy automático. Es el flujo estándar para este tipo de proyectos.

---

#### 3.1 Comprobar que tienes Git inicializado

1. Abre la terminal en la raíz del proyecto.
2. Ejecuta:
   ```bash
   git status
   ```
3. Si ves archivos listados o "On branch master/main", Git está configurado.

**Si dice "not a git repository":**
```bash
git init
git add .
git commit -m "Initial commit"
```

---

#### 3.2 Crear el repositorio en GitHub (si aún no existe)

1. Ve a [github.com](https://github.com) e inicia sesión.
2. Clic en el **+** (arriba a la derecha) → **"New repository"**.
3. **Repository name:** `next-tasktrkr` (o el nombre que uses).
4. Deja **Private** o **Public** como prefieras.
5. **No** marques "Add a README" (ya tienes uno).
6. Clic en **"Create repository"**.

---

#### 3.3 Conectar tu proyecto local con GitHub y subir

Si el repo ya existe en GitHub:

```bash
git remote add origin https://github.com/TU_USUARIO/next-tasktrkr.git
```

(Sustituye `TU_USUARIO` por tu usuario de GitHub.)

Si ya tenías `origin` configurado, omite ese comando.

Luego:

```bash
git add .
git commit -m "Ready for deploy"
git branch -M main
git push -u origin main
```

**Si tu rama se llama `master` en vez de `main`:**
```bash
git push -u origin master
```

**Qué hace cada comando:**
- `git add .` → Prepara todos los archivos modificados.
- `git commit` → Crea un punto de guardado con ese mensaje.
- `git push` → Envía esos cambios a GitHub.

Tras el `push`, tu código estará en GitHub y Vercel podrá leerlo.

---

### PARTE 4: Deploy en Vercel

#### ¿Qué es Vercel?

Vercel es la empresa detrás de Next.js. Su plataforma está pensada para desplegar aplicaciones Next.js con un par de clics. Te dan un dominio (por ejemplo `tasktrkr.vercel.app`) y un servidor que ejecuta tu código.

---

#### 4.1 Crear cuenta en Vercel

1. Ve a [vercel.com](https://vercel.com).
2. Clic en **"Sign up"**.
3. Elige **"Continue with GitHub"**.
4. Autoriza a Vercel cuando GitHub lo pida.

---

#### 4.2 Importar tu proyecto

1. En el dashboard de Vercel, clic en **"Add New..."** → **"Project"**.
2. Verás una lista de tus repositorios de GitHub. Busca `next-tasktrkr` (o el nombre de tu repo).
3. Clic en **"Import"** al lado de tu proyecto.

---

#### 4.3 Configurar el proyecto (pantalla de importación)

En la pantalla de configuración verás varias opciones:

| Campo | Qué poner | Por qué |
|-------|-----------|---------|
| **Project Name** | `tasktrkr` o el que quieras | Es el nombre que aparecerá en la URL. |
| **Framework Preset** | Next.js (debería detectarlo) | Ya está bien por defecto. |
| **Root Directory** | Dejar vacío | El proyecto está en la raíz. |
| **Build Command** | `npm run build` (o vacío) | Tu `package.json` ya tiene `"build": "prisma generate && next build"`. |
| **Output Directory** | Dejar vacío | Next.js lo maneja solo. |
| **Install Command** | `npm install` (o vacío) | Normalmente no hace falta cambiarlo. |

**No hagas clic en Deploy todavía.** Primero añadiremos las variables de entorno.

---

#### 4.4 Añadir variables de entorno (MUY IMPORTANTE)

Las variables de entorno son valores que tu app necesita en tiempo de ejecución pero que **no deben estar en el código** (por seguridad). En Vercel las defines en la web y se inyectan cuando la app se ejecuta.

##### Variable 1: DATABASE_URL

1. En la misma pantalla, busca **"Environment Variables"**.
2. En **Key** escribe: `DATABASE_URL`
3. En **Value** pega la URL completa de Neon (la que copiaste antes).
4. Deja marcado **Production**, **Preview** y **Development** (o al menos **Production**).
5. Clic en **"Add"** o en la tecla Enter.

##### Variable 2: JWT_SECRET

Tu app usa JWT para las sesiones. Necesita una clave secreta para firmar los tokens. Debe ser larga y aleatoria.

**Generar una clave segura:**

**Opción A – Terminal (recomendado):**
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```
Copia la salida (algo como `K7gNU3sdo+OL0wNhqoVWhr3g6s1xYv72ol/pe/Unols=`).

**Opción B – Generador online:** Busca "random string generator" y genera una cadena de al menos 32 caracteres.

1. En **Key** escribe: `JWT_SECRET`
2. En **Value** pega la clave generada.
3. Marca **Production** (y si quieres también Preview y Development).
4. Clic en **"Add"**.

**Por qué no usar la misma que en local:** En producción es mejor que la clave sea distinta. Si alguien obtuviera la de desarrollo, no tendría acceso a los datos de producción.

---

#### 4.5 Hacer el Deploy

1. Comprueba que has añadido **DATABASE_URL** y **JWT_SECRET**.
2. Clic en **"Deploy"**.
3. Verás un log en tiempo real del proceso:
   - **Installing dependencies** → Descarga las dependencias.
   - **Running build** → Ejecuta `prisma generate` y `next build`.
   - **Deploying** → Sube el resultado a los servidores.

**Puede tardar 2–5 minutos.**

---

#### 4.6 Si el build falla

1. En la pantalla del deploy, verás un log con mensajes en rojo.
2. Errores frecuentes y qué revisar:

   | Error | Posible causa | Solución |
   |-------|----------------|----------|
   | `Prisma can't find DATABASE_URL` | Variable mal configurada | Revisa que `DATABASE_URL` esté en Vercel sin espacios ni comillas extra. |
   | `JWT_SECRET is not defined` | Falta la variable | Añade `JWT_SECRET` en Environment Variables. |
   | `Can't reach database server` | BD inaccesible o URL mal copiada | Verifica la URL, que tenga `?sslmode=require` y que el proyecto de Neon esté activo. |
   | `Module not found` o error de import | Algún archivo no subido o ruta incorrecta | Comprueba que el proyecto está completo en GitHub. |

3. Después de corregir las variables, en Vercel ve a **Deployments** → clic en los tres puntos del último deployment → **"Redeploy"**.

---

#### 4.7 Si el build termina bien

1. Verás algo como **"Congratulations! Your project has been deployed."**
2. Clic en **"Visit"** o en la URL que te muestra (ej: `https://tasktrkr-xxx.vercel.app`).
3. Tu app debería cargar en esa URL.

---

### PARTE 5: Verificar que todo funciona

Sigue este orden para comprobar que la app funciona correctamente:

1. **Página de inicio**  
   Abre la URL de Vercel. Deberías ser redirigido a `/login`.

2. **Registro**  
   - Clic en "Regístrate" o ve a `/signup`.
   - Crea un usuario con email y contraseña (mínimo 6 caracteres).
   - Deberías ser redirigido a `/boards`.

3. **Crear tablero**  
   - Clic en "Crear Tablero".
   - Pon un título y guarda.
   - Deberías ver el tablero en la lista.

4. **Abrir tablero**  
   - Entra en el tablero.
   - Crea una lista y alguna tarjeta.
   - Prueba el drag & drop.

5. **Cerrar sesión y volver a entrar**  
   - Clic en el icono de logout.
   - Vuelve a iniciar sesión con el mismo usuario.
   - Los datos deberían seguir ahí (están en la BD de Neon).

Si todo esto funciona, el deploy está correcto.

---

### PARTE 6: Despliegues automáticos

Cada vez que hagas `git push` a la rama que conectaste (main/master), Vercel detectará el cambio y hará un nuevo deploy automáticamente. No necesitas repetir los pasos manualmente.

Puedes ver el historial de deploys en **Vercel → tu proyecto → Deployments**.

---

### PARTE 7: Preguntas frecuentes

##### ¿Puedo cambiar la URL de mi app?

Sí. En Vercel → Project → Settings → Domains puedes:
- Cambiar el subdominio (ej: `tasktrkr` en `tasktrkr.vercel.app`).
- Añadir un dominio propio si lo tienes.

##### ¿Las variables de entorno son seguras?

Sí. Vercel las almacena cifradas y no se muestran completas en los logs. No se incluyen en el código que se sube a GitHub.

##### ¿Qué pasa si me quedo sin espacio en Neon?

En el plan gratuito de Neon suele haber unos 512 MB. Para una app de uso personal o portfolio es suficiente. Si crece, puedes pasar a un plan de pago o mover la BD a otro proveedor.

##### ¿Puedo tener varios entornos (desarrollo, producción)?

Sí. En Vercel puedes definir variables distintas para Production, Preview y Development. Para development, muchas veces se sigue usando tu `.env` local.

##### ¿Los videos e imágenes de /public se suben?

Sí. Todo lo que está en la carpeta `public` se despliega. Ten en cuenta que los archivos muy grandes pueden hacer el deploy más lento. El plan gratuito de Vercel tiene límites de tamaño de proyecto.

---

### Glosario rápido

| Término | Explicación |
|---------|-------------|
| **Deploy** | Subir y publicar tu app en servidores accesibles por internet. |
| **Serverless** | Modelo donde cada petición se atiende en una función efímera, sin un servidor siempre encendido. |
| **Environment Variable** | Valor configurado en el sistema o en la plataforma, no en el código fuente. |
| **Connection string** | Cadena que contiene toda la información para conectarse a una base de datos. |
| **Build** | Proceso de compilación que convierte tu código en algo ejecutable en producción. |
| **Migration** | Cambio versionado en el esquema de la base de datos (crear tablas, columnas, etc.). |

---

### Resumen: Checklist antes del deploy

- [ ] Cuenta en Neon creada, proyecto creado, connection string copiada.
- [ ] Migraciones aplicadas con `prisma migrate deploy` a la BD de Neon.
- [ ] Código subido a GitHub con `git push`.
- [ ] Proyecto importado en Vercel desde GitHub.
- [ ] Variables `DATABASE_URL` y `JWT_SECRET` configuradas en Vercel.
- [ ] Deploy completado sin errores.
- [ ] Pruebas realizadas: registro, login, crear tablero, listas, tarjetas.

Si tienes dudas en algún paso, vuelve a leer la sección correspondiente. Cada apartado incluye el motivo de lo que estás haciendo.
