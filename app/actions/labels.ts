"use server";
import { revalidatePath } from "next/cache";
import { ActionError, runAction, type ActionResult } from "@/lib/actionResult";
import {
  LABEL_LIMITS,
  normalizeLabelName,
  requireIdList,
  requireLabelColor,
  type LabelData,
  type LabelTarget,
} from "@/lib/labels";
import {
  requireBoardAccess,
  requireCardAccess,
  requireLabelAccess,
  requireListAccess,
} from "@/lib/ownership";
import { prisma } from "@/lib/prisma";
import { publishBoardEvent } from "@/lib/boardEvents";

/**
 * Crea una etiqueta al final de las del tablero.
 * Devuelve la etiqueta creada para que la UI pueda mostrarla sin esperar al refresco.
 *
 * Con `assignTo` además se la asigna a esa tarjeta o lista en la misma transacción: así la
 * página revalidada ya la trae asignada (con una segunda acción, la revalidación podría
 * llegar antes y deshacer la asignación optimista).
 */
export async function createLabel(
  boardId: string,
  name: string,
  color: string,
  assignTo?: LabelTarget
): Promise<ActionResult<LabelData>> {
  return runAction("Error al crear la etiqueta", async () => {
    const cleanName = normalizeLabelName(name);
    const cleanColor = requireLabelColor(color);
    const { board, userId } = await requireBoardAccess(boardId, "editor");
    const target = assignTo === undefined ? null : await requireOwnedTarget(assignTo);
    if (target && target.boardId !== board.id) throw new ActionError("Datos inválidos");

    const label = await prisma.$transaction(async (tx) => {
      // Dos creaciones a la vez podrían saltarse el límite o repetir `order`
      await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${board.id} FOR NO KEY UPDATE`;

      const count = await tx.label.count({ where: { boardId: board.id } });
      if (count >= LABEL_LIMITS.perBoard) {
        throw new ActionError(`Un tablero no puede tener más de ${LABEL_LIMITS.perBoard} etiquetas`);
      }
      const last = await tx.label.findFirst({
        where: { boardId: board.id },
        orderBy: { order: "desc" },
        select: { order: true },
      });
      return tx.label.create({
        data: {
          boardId: board.id,
          name: cleanName,
          color: cleanColor,
          order: last ? last.order + 1 : 0,
          ...(target?.kind === "card" && { cards: { create: { cardId: target.id } } }),
          ...(target?.kind === "list" && { lists: { create: { listId: target.id } } }),
        },
        select: { id: true, name: true },
      });
    });

    revalidatePath(`/boards/${board.id}`);
    await publishBoardEvent(board.id, "labels", userId);
    return { ...label, color: cleanColor };
  });
}

export async function updateLabel(
  labelId: string,
  name: string,
  color: string
): Promise<ActionResult> {
  return runAction("Error al actualizar la etiqueta", async () => {
    const cleanName = normalizeLabelName(name);
    const cleanColor = requireLabelColor(color);
    const { label, userId } = await requireLabelAccess(labelId, "editor");
    await prisma.label.update({
      where: { id: label.id },
      data: { name: cleanName, color: cleanColor },
    });
    revalidatePath(`/boards/${label.boardId}`);
    await publishBoardEvent(label.boardId, "labels", userId);
  });
}

/** Borra la etiqueta; sus asignaciones (CardLabel, ListLabel) se borran en cascada. */
export async function deleteLabel(labelId: string): Promise<ActionResult> {
  return runAction("Error al borrar la etiqueta", async () => {
    const { label, userId } = await requireLabelAccess(labelId, "editor");
    await prisma.label.delete({ where: { id: label.id } });
    revalidatePath(`/boards/${label.boardId}`);
    await publishBoardEvent(label.boardId, "labels", userId);
  });
}

/**
 * Recibe el orden completo de las etiquetas del tablero (son pocas), así el servidor
 * reescribe `order` de 0..n-1 y nunca quedan huecos ni duplicados.
 *
 * No revalida: la UI ya será optimista (ver reorderBoards).
 */
export async function reorderLabels(boardId: string, orderedIds: string[]): Promise<ActionResult> {
  return runAction("Error al reordenar las etiquetas", async () => {
    requireIdList(orderedIds);
    const { board, userId } = await requireBoardAccess(boardId, "editor");

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Board" WHERE id = ${board.id} FOR NO KEY UPDATE`;
      const current = await tx.label.findMany({
        where: { boardId: board.id },
        select: { id: true },
      });

      // Deben ser exactamente las etiquetas del tablero: ni ajenas, ni faltar ninguna
      const owned = new Set(current.map((l) => l.id));
      if (orderedIds.length !== owned.size || !orderedIds.every((id) => owned.has(id))) {
        throw new ActionError("Las etiquetas no están sincronizadas, recarga la página");
      }

      await tx.$executeRaw`
        UPDATE "Label" AS l
        SET "order" = v.position - 1, "updatedAt" = NOW() AT TIME ZONE 'UTC'
        FROM unnest(${orderedIds}::text[]) WITH ORDINALITY AS v(id, position)
        WHERE l.id = v.id AND l."order" <> v.position - 1`;
    });
    await publishBoardEvent(board.id, "labels", userId);
  });
}

// ───────────────────────── Asignación a tarjetas y listas ─────────────────────────

/** Comprueba que el usuario puede editar la tarjeta o lista y devuelve su tablero. */
async function requireOwnedTarget(target: LabelTarget) {
  if (target?.kind === "card") {
    const { card } = await requireCardAccess(target.id, "editor");
    return { kind: "card" as const, id: card.id, boardId: card.list.boardId };
  }
  if (target?.kind === "list") {
    const { list } = await requireListAccess(target.id, "editor");
    return { kind: "list" as const, id: list.id, boardId: list.boardId };
  }
  throw new ActionError("Datos inválidos");
}

/**
 * Pone o quita una etiqueta de una tarjeta. Es idempotente: asignar una ya asignada
 * o quitar una que no estaba no falla.
 *
 * No revalida: la UI ya será optimista (ver setCardDone).
 */
export async function setCardLabel(
  cardId: string,
  labelId: string,
  assigned: boolean
): Promise<ActionResult> {
  return runAction("Error al actualizar las etiquetas de la tarjeta", async () => {
    if (typeof assigned !== "boolean") throw new ActionError("Datos inválidos");
    const [{ card, userId }, { label }] = await Promise.all([
      requireCardAccess(cardId, "editor"),
      requireLabelAccess(labelId, "editor"),
    ]);

    // Una tarjeta solo puede usar etiquetas de su propio tablero
    if (card.list.boardId !== label.boardId) throw new ActionError("Etiqueta no válida");

    if (assigned) {
      await prisma.cardLabel.createMany({
        data: { cardId: card.id, labelId: label.id },
        skipDuplicates: true,
      });
    } else {
      await prisma.cardLabel.deleteMany({ where: { cardId: card.id, labelId: label.id } });
    }
    await publishBoardEvent(card.list.boardId, "labels", userId);
  });
}

/**
 * Pone o quita una etiqueta de una lista. Es idempotente, como setCardLabel.
 *
 * No revalida: la UI ya será optimista (ver setCardDone).
 */
export async function setListLabel(
  listId: string,
  labelId: string,
  assigned: boolean
): Promise<ActionResult> {
  return runAction("Error al actualizar las etiquetas de la lista", async () => {
    if (typeof assigned !== "boolean") throw new ActionError("Datos inválidos");
    const [{ list, userId }, { label }] = await Promise.all([
      requireListAccess(listId, "editor"),
      requireLabelAccess(labelId, "editor"),
    ]);

    // Una lista solo puede usar etiquetas de su propio tablero
    if (list.boardId !== label.boardId) throw new ActionError("Etiqueta no válida");

    if (assigned) {
      await prisma.listLabel.createMany({
        data: { listId: list.id, labelId: label.id },
        skipDuplicates: true,
      });
    } else {
      await prisma.listLabel.deleteMany({ where: { listId: list.id, labelId: label.id } });
    }
    await publishBoardEvent(list.boardId, "labels", userId);
  });
}
