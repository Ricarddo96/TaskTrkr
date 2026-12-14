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
- [Errores corregidos](#errores-corregidos)
- [Cómo se comprobó](#cómo-se-comprobó)
- [Qué hacer al actualizar](#qué-hacer-al-actualizar)
- [Pendiente](#pendiente)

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

## Errores corregidos

| Error | Causa | Solución |
| :--- | :--- | :--- |
| **Seguridad:** un usuario podía mover una tarjeta suya a la lista de otro y alterar su orden | `reorderCard` comprobaba la tarjeta, pero no la lista de destino | Comprueba ambas con `lib/ownership.ts` |
| `/boards/[id]` mostraba un error sin sesión | La función de sesión lanzaba un error y la redirección no llegaba a ejecutarse | `requirePageSession` redirige a `/login` |
| Se podían crear cuentas con contraseñas de menos de 6 caracteres | Solo lo comprobaba el navegador | Lo comprueba `signup` |
| No se podía borrar la descripción de una tarjeta | Un texto vacío se convertía en `undefined`, que Prisma ignora | Se guarda `null` |
| Los mensajes de error de acceso salían en verde | El color dependía de que el texto incluyera la palabra «Error» | Siempre en rojo |

## Cómo se comprobó

Se compiló la aplicación en modo producción y se recorrió con un navegador real contra una base de datos temporal. La batería final tiene 67 comprobaciones y todas pasan. Cubre cuenta, tableros, listas, tarjetas, archivado, perfil, carga, errores y límite de intentos.

Algunas situaciones se provocaron a propósito:

- **Mover una tarjeta a una lista ajena**, modificando la petición. En el código original funcionaba; ahora se rechaza.
- **30 contraseñas a la vez.** Exactamente 5 llegaron a comprobarse.
- **Base de datos bloqueada**, para ver los esqueletos, y **una tabla ausente**, para ver la página de error y recuperarse con «Reintentar».

La comprobación de tipos no da errores. ESLint muestra los mismos 5 errores que había antes de empezar. Las pruebas fueron temporales y no están en el repositorio.

## Qué hacer al actualizar

**En local**, con el servidor de desarrollo parado:

```bash
npx prisma migrate deploy
npx prisma generate
npm run dev
```

Sin la tabla `LoginAttempt` falla cualquier inicio de sesión.

**En producción** no hay que hacer nada especial: `npm run build` aplica la migración y genera el cliente. No hay variables de entorno nuevas y las sesiones abiertas siguen siendo válidas.

## Pendiente

Estos dos errores ya existían y no se han corregido:

1. **Mover una tarjeta a otra lista puede no guardarse.** Se ve en la lista nueva, pero vuelve a la anterior al recargar. `handleDragOver` la cambia de lista en pantalla antes de soltarla, y `handleCardDragEnd` cree que no se ha movido. Está en `BoardWithDragDrop.tsx`.
2. **Borrar una lista o tarjeta activa deja un hueco en el orden.** Un movimiento posterior puede guardar una posición distinta de la que se ve. Se detectó leyendo `deleteList` y `deleteCard`; no se ha reproducido.

El resto de limitaciones está en el [`README.md`](README.md#limitaciones-conocidas).
