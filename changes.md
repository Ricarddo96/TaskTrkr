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
