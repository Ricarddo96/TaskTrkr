"use client";
import { useBoardEvents } from "./useBoardEvents";

/** Mantiene abierta la conexión de cambios en vivo del tablero. No pinta nada. */
export default function BoardEvents({
  boardId,
  currentUserId,
  after,
}: {
  boardId: string;
  currentUserId: string;
  after: number;
}) {
  useBoardEvents(boardId, currentUserId, after);
  return null;
}
