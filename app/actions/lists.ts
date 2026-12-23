"use server";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireBoardAccess, requireListAccess } from "@/lib/ownership";
import { prisma } from "@/lib/prisma";
import { restoreListInTx } from "@/lib/restoreList";
import { publishBoardEvent } from "@/lib/boardEvents";

export async function createList(boardId: string, title: string): Promise<ActionResult> {
  return runAction("Error al crear la lista", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const { board, userId } = await requireBoardAccess(boardId, "editor");
    const lastList = await prisma.list.findFirst({
      where: { boardId: board.id, archived: false },
      orderBy: { order: "desc" },
      select: { order: true },
    });
    await prisma.list.create({
      data: {
        title: cleanTitle,
        boardId: board.id,
        order: lastList ? lastList.order + 1 : 0,
      },
    });
    revalidatePath(`/boards/${board.id}`);
    await publishBoardEvent(board.id, "lists", userId);
  });
}

// de momento solo podemos actualizar el titulo mas adelante actualizaremos todos los campos
export async function updateList(listId: string, title: string): Promise<ActionResult> {
  return runAction("Error al actualizar la lista", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const { list, userId } = await requireListAccess(listId, "editor");
    await prisma.list.update({ where: { id: list.id }, data: { title: cleanTitle } });
    revalidatePath(`/boards/${list.boardId}`);
    await publishBoardEvent(list.boardId, "lists", userId);
  });
}

export async function deleteList(listId: string): Promise<ActionResult> {
  return runAction("Error al borrar la lista", async () => {
    const { list, userId } = await requireListAccess(listId, "editor");
    await prisma.list.delete({ where: { id: list.id } });
    revalidatePath(`/boards/${list.boardId}`);
    await publishBoardEvent(list.boardId, "lists", userId);
  });
}

/** Mueve una lista dentro de su tablero. La posición de origen se lee de la BD, no del cliente. */
export async function reorderList(listId: string, newIndex: number): Promise<ActionResult> {
  return runAction("Error al mover la lista", async () => {
    if (!Number.isInteger(newIndex) || newIndex < 0) throw new ActionError("Datos inválidos");
    const {
      list: { id, boardId, order: oldOrder },
      userId,
    } = await requireListAccess(listId, "editor");

    await prisma.$transaction(async (tx) => {
      // Acotar newIndex al rango real del board (race conditions / UI desfasada)
      const totalLists = await tx.list.count({ where: { boardId, archived: false } });
      if (totalLists <= 0) return;

      const clampedNewIndex = Math.min(newIndex, totalLists - 1);
      if (clampedNewIndex === oldOrder) return;

      if (oldOrder < clampedNewIndex) {
        // Mover a la derecha: las listas entre medias bajan 1
        await tx.list.updateMany({
          where: { boardId, archived: false, order: { gt: oldOrder, lte: clampedNewIndex } },
          data: { order: { decrement: 1 } },
        });
      } else {
        // Mover a la izquierda: las listas entre medias suben 1
        await tx.list.updateMany({
          where: { boardId, archived: false, order: { gte: clampedNewIndex, lt: oldOrder } },
          data: { order: { increment: 1 } },
        });
      }
      await tx.list.update({ where: { id }, data: { order: clampedNewIndex } });
    });
    revalidatePath(`/boards/${boardId}`);
    await publishBoardEvent(boardId, "lists", userId);
  });
}

// ───────────────────────── Archivado ─────────────────────────

/**
 * Archiva una lista (con sus tarjetas) sin borrarla.
 * Conserva id, boardId y order para restaurarla en la misma posición.
 */
export async function archiveList(listId: string): Promise<ActionResult> {
  return runAction("Error al archivar la lista", async () => {
    const { list, userId } = await requireListAccess(listId, "editor");
    if (!list.archived) {
      await prisma.$transaction([
        prisma.list.updateMany({
          where: { boardId: list.boardId, archived: false, order: { gt: list.order } },
          data: { order: { decrement: 1 } },
        }),
        prisma.list.update({
          where: { id: list.id },
          data: { archived: true, archivedAt: new Date() },
        }),
      ]);
    }
    revalidatePath(`/boards/${list.boardId}`);
    await publishBoardEvent(list.boardId, "lists", userId);
  });
}

/** Restaura una lista archivada en su posición original. */
export async function restoreList(listId: string): Promise<ActionResult> {
  return runAction("Error al restaurar la lista", async () => {
    const { list, userId } = await requireListAccess(listId, "editor");
    if (list.archived) {
      await prisma.$transaction((tx) => restoreListInTx(tx, list));
    }
    revalidatePath(`/boards/${list.boardId}`);
    await publishBoardEvent(list.boardId, "lists", userId);
  });
}

/** Borrado definitivo: solo sobre listas archivadas (sus tarjetas se borran en cascada). */
export async function deleteArchivedList(listId: string): Promise<ActionResult> {
  return runAction("Error al eliminar la lista", async () => {
    const { list, userId } = await requireListAccess(listId, "editor");
    if (!list.archived) {
      throw new ActionError("Solo se pueden eliminar definitivamente listas archivadas");
    }
    await prisma.list.delete({ where: { id: list.id } });
    revalidatePath(`/boards/${list.boardId}`);
    await publishBoardEvent(list.boardId, "lists", userId);
  });
}
