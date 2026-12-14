"use server";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireOwnedCard, requireOwnedList } from "@/lib/ownership";
import { prisma } from "@/lib/prisma";
import { restoreListInTx } from "@/lib/restoreList";

export async function createCard(
  listId: string,
  title: string,
  description: string
): Promise<ActionResult> {
  return runAction("Error al crear la tarjeta", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const list = await requireOwnedList(listId);
    const lastCard = await prisma.card.findFirst({
      where: { listId: list.id, archived: false },
      orderBy: { order: "desc" },
      select: { order: true },
    });
    await prisma.card.create({
      data: {
        title: cleanTitle,
        description: description.trim() || null,
        listId: list.id,
        order: lastCard ? lastCard.order + 1 : 0,
      },
    });
    revalidatePath(`/boards/${list.boardId}`);
  });
}

export async function updateCard(
  cardId: string,
  title: string,
  description: string
): Promise<ActionResult> {
  return runAction("Error al actualizar la tarjeta", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const card = await requireOwnedCard(cardId);
    await prisma.card.update({
      where: { id: card.id },
      // null (y no undefined) para que una descripción vacía la borre
      data: { title: cleanTitle, description: description.trim() || null },
    });
    revalidatePath(`/boards/${card.list.boardId}`);
  });
}

export async function deleteCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al borrar la tarjeta", async () => {
    const card = await requireOwnedCard(cardId);
    await prisma.card.delete({ where: { id: card.id } });
    revalidatePath(`/boards/${card.list.boardId}`);
  });
}

/**
 * No revalida: la UI ya es optimista, y una respuesta con datos del servidor podría
 * pisar un segundo arrastre hecho mientras esta acción estaba en curso.
 */
export async function reorderCard(
  cardId: string,
  newListId: string,
  newIndex: number
): Promise<ActionResult> {
  return runAction("Error al mover la tarjeta", async () => {
    if (!Number.isInteger(newIndex) || newIndex < 0) throw new ActionError("Datos inválidos");

    // La lista de destino también tiene que ser del usuario, no solo la tarjeta
    const [card, targetList] = await Promise.all([
      requireOwnedCard(cardId),
      requireOwnedList(newListId),
    ]);

    await prisma.$transaction(async (tx) => {
      if (card.listId !== targetList.id) {
        // A. Hueco en la lista origen: Restar 1 a las que estaban por debajo
        await tx.card.updateMany({
          where: { listId: card.listId, archived: false, order: { gt: card.order } },
          data: { order: { decrement: 1 } },
        });
        // B. Espacio en lista destino: Sumar 1 a las que están por debajo del nuevo índice
        await tx.card.updateMany({
          where: { listId: targetList.id, archived: false, order: { gte: newIndex } },
          data: { order: { increment: 1 } },
        });
      } else if (card.order < newIndex) {
        // C. Mover dentro de la misma lista (Lógica de desplazamiento)
        await tx.card.updateMany({
          where: { listId: card.listId, archived: false, order: { gt: card.order, lte: newIndex } },
          data: { order: { decrement: 1 } },
        });
      } else if (card.order > newIndex) {
        await tx.card.updateMany({
          where: { listId: card.listId, archived: false, order: { gte: newIndex, lt: card.order } },
          data: { order: { increment: 1 } },
        });
      }
      // Finalmente, mover la tarjeta a su sitio
      await tx.card.update({
        where: { id: card.id },
        data: { listId: targetList.id, order: newIndex },
      });
    });
  });
}

// ───────────────────────── Done / Archivado ─────────────────────────

/** No revalida: la UI ya es optimista (ver reorderCard). */
export async function setCardDone(cardId: string, done: boolean): Promise<ActionResult> {
  return runAction("Error al actualizar la tarjeta", async () => {
    const card = await requireOwnedCard(cardId);
    await prisma.card.update({ where: { id: card.id }, data: { done } });
  });
}

/**
 * Archiva una tarjeta sin borrarla.
 * Conserva id, listId y order (su posición) para poder restaurarla en el mismo sitio.
 * Las tarjetas activas que estaban debajo suben 1 para que el orden activo siga siendo continuo.
 *
 * No revalida: el cliente refresca cuando termina la animación de salida; hacerlo aquí
 * quitaría la tarjeta del DOM antes de que se viera.
 */
export async function archiveCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al archivar la tarjeta", async () => {
    const card = await requireOwnedCard(cardId);
    if (card.archived) return;

    await prisma.$transaction([
      prisma.card.updateMany({
        where: { listId: card.listId, archived: false, order: { gt: card.order } },
        data: { order: { decrement: 1 } },
      }),
      prisma.card.update({
        where: { id: card.id },
        data: { archived: true, archivedAt: new Date() },
      }),
    ]);
  });
}

/**
 * Restaura una tarjeta archivada en su lista original y en su posición original
 * (acotada al número de tarjetas activas). Si su lista también está archivada, la restaura también.
 */
export async function restoreCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al restaurar la tarjeta", async () => {
    const card = await requireOwnedCard(cardId);
    if (card.archived) {
      await prisma.$transaction(async (tx) => {
        if (card.list.archived) await restoreListInTx(tx, card.list);

        const activeCount = await tx.card.count({
          where: { listId: card.listId, archived: false },
        });
        const position = Math.max(0, Math.min(card.order, activeCount));

        await tx.card.updateMany({
          where: { listId: card.listId, archived: false, order: { gte: position } },
          data: { order: { increment: 1 } },
        });
        await tx.card.update({
          where: { id: card.id },
          data: { archived: false, archivedAt: null, order: position },
        });
      });
    }
    revalidatePath(`/boards/${card.list.boardId}`);
  });
}

/** Borrado definitivo: solo se permite sobre tarjetas archivadas. */
export async function deleteArchivedCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al eliminar la tarjeta", async () => {
    const card = await requireOwnedCard(cardId);
    if (!card.archived) {
      throw new ActionError("Solo se pueden eliminar definitivamente tarjetas archivadas");
    }
    await prisma.card.delete({ where: { id: card.id } });
    revalidatePath(`/boards/${card.list.boardId}`);
  });
}
