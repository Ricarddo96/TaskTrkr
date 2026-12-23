"use server";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireCardAccess, requireListAccess } from "@/lib/ownership";
import { CARD_ORDER } from "@/lib/cardOrder";
import { prisma } from "@/lib/prisma";
import { restoreListInTx } from "@/lib/restoreList";
import { publishBoardEvent } from "@/lib/boardEvents";

export async function createCard(
  listId: string,
  title: string,
  description: string
): Promise<ActionResult> {
  return runAction("Error al crear la tarjeta", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const { list, userId } = await requireListAccess(listId, "editor");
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
    await publishBoardEvent(list.boardId, "cards", userId);
  });
}

export async function updateCard(
  cardId: string,
  title: string,
  description: string
): Promise<ActionResult> {
  return runAction("Error al actualizar la tarjeta", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const { card, userId } = await requireCardAccess(cardId, "editor");
    await prisma.card.update({
      where: { id: card.id },
      // null (y no undefined) para que una descripción vacía la borre
      data: { title: cleanTitle, description: description.trim() || null },
    });
    revalidatePath(`/boards/${card.list.boardId}`);
    await publishBoardEvent(card.list.boardId, "cards", userId);
  });
}

export async function deleteCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al borrar la tarjeta", async () => {
    const { card, userId } = await requireCardAccess(cardId, "editor");
    await prisma.card.delete({ where: { id: card.id } });
    revalidatePath(`/boards/${card.list.boardId}`);
    await publishBoardEvent(card.list.boardId, "cards", userId);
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

    // Hay que poder editar tanto la tarjeta como la lista de destino (pueden ser de
    // tableros distintos)
    const [{ card, userId }, { list: targetList }] = await Promise.all([
      requireCardAccess(cardId, "editor"),
      requireListAccess(newListId, "editor"),
    ]);

    await prisma.$transaction(async (tx) => {
      // Dos movimientos a la vez en el mismo tablero se pisarían las posiciones
      await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${targetList.boardId} FOR NO KEY UPDATE`;
      const { listId, order } = await tx.card.findUniqueOrThrow({ where: { id: card.id } });

      if (listId !== targetList.id) {
        // Hueco en la lista origen: restar 1 a las que estaban por debajo
        await tx.card.updateMany({
          where: { listId, archived: false, order: { gt: order } },
          data: { order: { decrement: 1 } },
        });
        await tx.card.update({ where: { id: card.id }, data: { listId: targetList.id } });
      }

      // Las etiquetas son del tablero: si la tarjeta cambia de tablero, las del anterior no valen
      if (targetList.boardId !== card.list.boardId) {
        await tx.cardLabel.deleteMany({ where: { cardId: card.id } });
      }

      // newIndex es una posición en pantalla, no un valor de `order`: borrar tarjetas deja huecos.
      // Se inserta por posición y se renumera la lista de destino.
      const others = await tx.card.findMany({
        where: { listId: targetList.id, archived: false, id: { not: card.id } },
        orderBy: CARD_ORDER,
        select: { id: true },
      });
      const ids = others.map((c) => c.id);
      ids.splice(newIndex, 0, card.id);

      // En una sola consulta, para no agotar el tiempo de la transacción en listas largas
      await tx.$executeRaw`
        UPDATE "Card" AS c
        SET "order" = v.position - 1, "updatedAt" = NOW() AT TIME ZONE 'UTC'
        FROM unnest(${ids}::text[]) WITH ORDINALITY AS v(id, position)
        WHERE c.id = v.id AND c."order" <> v.position - 1`;
    });
    await publishBoardEvent(card.list.boardId, "cards", userId);
    // Cambió de tablero: el de destino también tiene una tarjeta nueva
    if (targetList.boardId !== card.list.boardId) {
      await publishBoardEvent(targetList.boardId, "cards", userId);
    }
  });
}

// ───────────────────────── Done / Archivado ─────────────────────────

/** No revalida: la UI ya es optimista (ver reorderCard). */
export async function setCardDone(cardId: string, done: boolean): Promise<ActionResult> {
  return runAction("Error al actualizar la tarjeta", async () => {
    const { card, userId } = await requireCardAccess(cardId, "editor");
    await prisma.card.update({ where: { id: card.id }, data: { done } });
    await publishBoardEvent(card.list.boardId, "cards", userId);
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
    const { card, userId } = await requireCardAccess(cardId, "editor");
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
    await publishBoardEvent(card.list.boardId, "cards", userId);
  });
}

/**
 * Restaura una tarjeta archivada en su lista original y en su posición original
 * (acotada al número de tarjetas activas). Si su lista también está archivada, la restaura también.
 */
export async function restoreCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al restaurar la tarjeta", async () => {
    const { card, userId } = await requireCardAccess(cardId, "editor");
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
    await publishBoardEvent(card.list.boardId, "cards", userId);
  });
}

/** Borrado definitivo: solo se permite sobre tarjetas archivadas. */
export async function deleteArchivedCard(cardId: string): Promise<ActionResult> {
  return runAction("Error al eliminar la tarjeta", async () => {
    const { card, userId } = await requireCardAccess(cardId, "editor");
    if (!card.archived) {
      throw new ActionError("Solo se pueden eliminar definitivamente tarjetas archivadas");
    }
    await prisma.card.delete({ where: { id: card.id } });
    revalidatePath(`/boards/${card.list.boardId}`);
    await publishBoardEvent(card.list.boardId, "cards", userId);
  });
}
