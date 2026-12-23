import { getSession } from "@/lib/authUser";
import { createBoardEventStream, getLatestEventId } from "@/lib/boardEvents";
import { getBoardAccess } from "@/lib/ownership";

/**
 * GET /api/boards/:id/events → Server-Sent Events con los cambios del tablero.
 * Pueden escucharlo el propietario, los miembros y quienes ven el tablero por la
 * visibilidad Workspace. Sin sesión, 401; sin acceso, 404 (como la página).
 *
 * Desde dónde se escucha: la cabecera Last-Event-ID (reconexión automática del navegador),
 * si no `?after=<id>` (la página manda el último evento que vio al renderizarse) y, si no,
 * desde el último evento de ahora.
 *
 * La conexión dura menos que `maxDuration` y se cierra sola: el navegador reconecta y
 * retoma desde su último id (ver lib/boardEvents.ts).
 */
export const maxDuration = 60;

const parseCursor = (value: string | null) =>
  value !== null && /^\d{1,10}$/.test(value) && Number(value) <= 2_147_483_647 ? Number(value) : null;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  const { id } = await params;
  if (!(await getBoardAccess(id, session.userId))) return new Response(null, { status: 404 });

  const after =
    parseCursor(request.headers.get("last-event-id")) ??
    parseCursor(new URL(request.url).searchParams.get("after")) ??
    (await getLatestEventId(id));

  return new Response(
    createBoardEventStream({ boardId: id, userId: session.userId, after, signal: request.signal }),
    {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        // Que ningún proxy (nginx...) acumule la respuesta en vez de enviarla al momento
        "X-Accel-Buffering": "no",
      },
    }
  );
}
