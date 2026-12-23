import { getBoardAccess } from "./ownership";
import { prisma } from "./prisma";

/*
 * Actualizaciones en vivo de un tablero (Server-Sent Events) sin estado en memoria: cada
 * cambio se anota en la tabla BoardEvent y cada conexión SSE la consulta cada poco.
 * Así funciona en serverless (Vercel), donde dos peticiones pueden caer en instancias
 * distintas y una conexión no vive más que `maxDuration`: el cliente reconecta solo y
 * retoma desde su último id (Last-Event-ID), sin perder ni repetir eventos.
 *
 * Un evento solo dice QUE algo cambió y quién lo hizo, nunca los datos: el cliente los
 * vuelve a pedir con sus propios permisos.
 */

export const BOARD_EVENT_TYPES = ["board", "lists", "cards", "labels", "members"] as const;
export type BoardEventType = (typeof BOARD_EVENT_TYPES)[number];

const RETENTION_MS = 60 * 60 * 1000;
/** Cada publicación tiene esta probabilidad de limpiar los eventos antiguos. */
const PRUNE_PROBABILITY = 0.02;

/**
 * Anota un cambio en el tablero. Se llama DESPUÉS de que la escritura haya salido bien.
 * Nunca falla: si no se pudo anotar, el cambio ya está hecho y solo se pierde el aviso en
 * vivo (los demás lo verán al recargar).
 */
export async function publishBoardEvent(boardId: string, type: BoardEventType, actorId: string) {
  try {
    await prisma.boardEvent.create({ data: { boardId, type, actorId } });
    if (Math.random() < PRUNE_PROBABILITY) {
      await prisma.boardEvent.deleteMany({
        where: { createdAt: { lt: new Date(Date.now() - RETENTION_MS) } },
      });
    }
  } catch (error) {
    console.error("Error al publicar el evento del tablero:", error);
  }
}

/** Id del último evento del tablero (0 si no hay): desde ahí se escucha en una página nueva. */
export async function getLatestEventId(boardId: string): Promise<number> {
  const last = await prisma.boardEvent.findFirst({
    where: { boardId },
    orderBy: { id: "desc" },
    select: { id: true },
  });
  return last?.id ?? 0;
}

/** Un mensaje SSE. Sin `id` el navegador conserva el último que recibió. */
export function formatSseEvent(id: number | null, event: string, data: unknown) {
  return `${id === null ? "" : `id: ${id}\n`}event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export interface BoardEventStreamOptions {
  boardId: string;
  userId: string;
  /** Solo se envían eventos con id mayor */
  after: number;
  signal: AbortSignal;
  /** Cada cuánto se consulta la tabla */
  pollMs?: number;
  /** Cada cuánto se vuelve a comprobar que el usuario sigue teniendo acceso */
  accessCheckMs?: number;
  /** Cada cuánto se envía un comentario para que nada corte la conexión por inactividad */
  heartbeatMs?: number;
  /** Duración máxima: se cierra antes del `maxDuration` de la ruta y el cliente reconecta */
  maxMs?: number;
}

const BATCH = 100;
const RETRY_MS = 3000;

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done);
  });
}

/**
 * Flujo SSE de un tablero. Primero un evento `ready` con el cursor (así el navegador tiene
 * un Last-Event-ID desde el primer momento) y después un evento `board` por cada fila nueva.
 * Si el usuario pierde el acceso envía `revoked` y termina.
 */
export function createBoardEventStream({
  boardId,
  userId,
  after,
  signal,
  pollMs = 1500,
  accessCheckMs = 10_000,
  heartbeatMs = 15_000,
  maxMs = 50_000,
}: BoardEventStreamOptions) {
  const encoder = new TextEncoder();

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (chunk: string) => controller.enqueue(encoder.encode(chunk));
      const deadline = Date.now() + maxMs;
      let cursor = after;
      let lastAccessCheck = Date.now();
      let lastSent = Date.now();

      try {
        send(`retry: ${RETRY_MS}\n${formatSseEvent(cursor, "ready", {})}`);

        while (!signal.aborted && Date.now() < deadline) {
          await sleep(pollMs, signal);
          if (signal.aborted) break;

          if (Date.now() - lastAccessCheck >= accessCheckMs) {
            lastAccessCheck = Date.now();
            if (!(await getBoardAccess(boardId, userId))) {
              send(formatSseEvent(null, "revoked", {}));
              break;
            }
          }

          const events = await prisma.boardEvent.findMany({
            where: { boardId, id: { gt: cursor } },
            orderBy: { id: "asc" },
            take: BATCH,
            select: { id: true, type: true, actorId: true },
          });
          for (const event of events) {
            send(formatSseEvent(event.id, "board", { type: event.type, actorId: event.actorId }));
            cursor = event.id;
          }

          if (events.length > 0) lastSent = Date.now();
          else if (Date.now() - lastSent >= heartbeatMs) {
            send(": ping\n\n");
            lastSent = Date.now();
          }
        }
      } catch (error) {
        // Si falla (p. ej. la BD), se cierra y el navegador reconecta desde su último id
        if (!signal.aborted) console.error("Error en el flujo de eventos del tablero:", error);
      } finally {
        try {
          controller.close();
        } catch {
          // El cliente ya cerró la conexión
        }
      }
    },
  });
}
