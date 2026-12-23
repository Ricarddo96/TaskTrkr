# TODO

Lo que queda por hacer en próximas sesiones, por orden de importancia dentro de cada grupo.
Lo ya hecho está en [`changes.md`](changes.md) (sección 12, tableros colaborativos).

## Recordatorio para la próxima sesión

- [ ] **Decidir si hay varios propietarios o si se puede transferir la propiedad.** Se dejó
      para cuando la primera versión de los tableros colaborativos estuviera terminada, y ya
      lo está: hoy hay un único propietario (`Board.ownerId`), sin fila en `BoardMembership`,
      y los roles son solo Editor y Viewer. Cambiarlo toca `lib/ownership.ts`
      (`boardAccessWhere`, `resolveRole`), el panel de miembros y las pruebas de permisos.
      Lo más simple suele ser una acción «transferir» que intercambie `ownerId` con una
      membresía; varios propietarios exigen un rol `Owner` en `BoardMembership`.

## Tiempo real

- [ ] **Pausar la conexión con la pestaña oculta.** Cada pestaña abierta consulta la base de
      datos cada 1,5 s aunque no se vea. En Neon, eso mantiene la base despierta (coste).
      Cerrar el `EventSource` en `visibilitychange` y, al volver, reconectar con
      `Last-Event-ID` y refrescar una vez.
- [ ] **Sincronizar dos pestañas del mismo usuario.** Los eventos propios se ignoran (para no
      pisar un arrastre), así que otra pestaña del mismo usuario no se entera. Haría falta un
      id por pestaña que viaje con la acción y se guarde en `BoardEvent`.
- [ ] **Tiempo real en `/boards`.** Una invitación nueva, un tablero compartido o una
      expulsión no aparecen hasta recargar. Necesita un canal por usuario además del de
      tablero.
- [ ] **Avisar de que un tablero se ha borrado.** `deleteBoard` borra también sus eventos, así
      que quienes lo tienen abierto lo notan en la siguiente comprobación de acceso (≤ 10 s).
      Un canal por usuario lo haría inmediato.
- [ ] **No perder eventos por orden de commit.** Si un evento de id menor se confirma después
      de uno mayor justo entre dos consultas, la conexión lo salta. Es muy improbable y el
      siguiente evento lo corrige; se evitaría releyendo una ventana de ids ya enviados.
- [ ] **Reducir el coste de cada refresco.** Cada aviso vuelve a renderizar toda la página
      (archivados, miembros, amigos...). Un endpoint que devuelva solo listas y tarjetas
      bastaría para la mayoría de eventos, y el tipo del evento (`lists`, `cards`...) ya dice
      qué hay que pedir.
- [ ] **Probar arrastres de verdad.** jsdom no simula dnd-kit: lo que hace `BoardSync` con un
      arrastre en curso solo se comprobó a mano. Un test de extremo a extremo con Playwright
      (dos navegadores, uno arrastra y el otro edita) lo cubriría.

## Invitaciones y miembros

- [ ] **Invitaciones por email externo.** Hoy solo se invita con un enlace o buscando a un
      usuario registrado, que ve la invitación pendiente en la app. Falta enviar el correo:
      integrar un proveedor (Resend, Postmark...), plantilla, límite de envíos y manejar
      invitaciones a emails que aún no tienen cuenta (probablemente reutilizando
      `BoardInvite` con un campo `email`).
- [ ] **Volver al enlace de invitación tras iniciar sesión.** Hoy, si abres `/invite/[token]`
      sin sesión, hay que entrar y volver a abrir el enlace (el login siempre lleva a
      `/boards`). Para arreglarlo hace falta un parámetro `next` en /login y /signup con una
      redirección validada (solo rutas internas, para evitar redirecciones abiertas).
- [ ] **Límite de usos al crear un enlace.** `createInviteLink` y la base de datos ya admiten
      `maxUses`, pero el panel solo ofrece el rol y la duración.
- [ ] **Quien tiene una invitación pendiente y abre el tablero ve «no encontrado».** Podría ver
      la invitación (título, quién invita y botones de aceptar y rechazar) en vez del 404.
- [ ] **Avisar al propietario** cuando alguien acepta o rechaza una invitación (hoy solo lo ve
      si abre el panel).
- [ ] **Limpiar enlaces caducados o revocados.** No hay tarea que borre las filas antiguas de
      `BoardInvite`.
- [ ] **El límite de 50 miembros no es atómico.** Dos invitaciones a la vez en el último hueco
      pueden pasarse por uno. Se arreglaría contando dentro de una transacción con bloqueo.
- [ ] **Usar un enlace siendo ya miembro publica un evento inútil.** `acceptInviteLink` es
      idempotente (no gasta un uso), pero emite `members` igualmente y provoca un refresco
      en los demás.

## Tableros compartidos

- [ ] **Orden y etiquetas propias en tableros compartidos.** `Board.order` y `UserLabel`
      son del propietario; los tableros compartidos van en una sección aparte, sin
      reordenar ni etiquetar. Haría falta `order` y etiquetas por membresía.
- [ ] **Buscar y filtrar «Compartidos conmigo».** El buscador y el filtro por etiqueta de
      `/boards` solo afectan a los tableros propios (decidido a propósito, revisar si
      molesta).
- [ ] **Etiquetas personales que sobreviven a perder el acceso.** Si alguien deja de tener
      acceso a un tablero, sus filas de `BoardUserLabel` siguen ahí (invisibles). Filtrarlas
      al leer o borrarlas al salir.

## Calidad y documentación

- [ ] **Actualizar el `README.md`.** No describe todavía los miembros, las invitaciones, la
      visibilidad, el tiempo real ni sus límites (50 miembros, 20 intentos de enlace cada
      15 minutos, conexión de 50 s). Tampoco el panel de amigos.
- [ ] **Documentar las amistades en `changes.md`.** Esa funcionalidad (`Friendship`,
      `FriendsPanel`) se hizo antes y no tiene sección.
- [ ] **Los 5 errores de ESLint de siempre** (`setState` dentro de un efecto en `BoardForm`,
      `CardForm` (2), `ListForm` y `BoardWithDragDrop`). No son nuevos, pero conviene
      resolverlos; el de `BoardWithDragDrop` ahora tiene lógica de `BoardSync` al lado.
- [ ] **Los dos errores antiguos de la sección «Pendiente» de `changes.md`** (mover una
      tarjeta a otra lista puede no guardarse; borrar deja huecos en el orden). Conviene
      reproducirlos otra vez: con el tiempo real hay más movimientos concurrentes.
