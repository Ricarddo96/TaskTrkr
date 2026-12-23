"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useBoardSync } from "./BoardSyncContext";

export { REFRESH_DELAY_MS } from "./boardSync";

/**
 * Escucha los cambios de otros usuarios en el tablero (SSE, /api/boards/:id/events) y
 * vuelve a pedir la página. No hay actualizaciones optimistas: lo que llega es lo que dice
 * el servidor, pero SIN pisar lo que el usuario está haciendo: cuándo se pide el refresco y
 * si se aplican los datos lo decide BoardSync (ver boardSync.ts).
 *
 * - Los eventos del propio usuario se ignoran: sus acciones ya actualizan su pantalla (y
 *   algunas, como mover tarjetas, no revalidan a propósito).
 * - `after` es el último evento que vio la página al renderizarse; solo vale para la primera
 *   conexión. Las reconexiones (el servidor cierra cada ~50 s) las retoma el navegador solo
 *   con Last-Event-ID.
 * - Si el usuario pierde el acceso, el servidor envía `revoked`: al refrescar, la página
 *   devuelve «no encontrado». La reconexión siguiente recibe un 404 y el navegador no
 *   vuelve a intentarlo.
 */
export function useBoardEvents(boardId: string, currentUserId: string, after: number) {
  const router = useRouter();
  const sync = useBoardSync();
  // Dentro de una transición, `isPending` dura hasta que llegan los datos nuevos
  const [isPending, startTransition] = useTransition();

  // Quien pide el refresco al servidor
  useEffect(
    () => sync.attach(() => startTransition(() => router.refresh())),
    [sync, router, startTransition]
  );
  // Al terminar un refresco se pide el siguiente si, entretanto, llegó otro aviso
  useEffect(() => {
    if (!isPending) sync.refreshSettled();
  }, [isPending, sync]);

  // Cursor de la primera conexión a ESTE tablero: los refrescos de la página traen un
  // `after` nuevo, pero no deben reabrir la conexión; cambiar de tablero sí
  const [start, setStart] = useState({ boardId, after });
  if (start.boardId !== boardId) setStart({ boardId, after });

  useEffect(() => {
    const source = new EventSource(`/api/boards/${start.boardId}/events?after=${start.after}`);
    const changed = () => sync.markChanged();

    source.addEventListener("board", (event) => {
      try {
        const { actorId } = JSON.parse((event as MessageEvent<string>).data);
        if (actorId !== currentUserId) changed();
      } catch (error) {
        console.error("Evento del tablero no válido:", error);
      }
    });
    source.addEventListener("revoked", changed);

    return () => source.close();
  }, [start, currentUserId, sync]);
}
