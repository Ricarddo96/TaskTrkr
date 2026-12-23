"use server";
import { revalidatePath } from "next/cache";
import { ActionError, runAction, type ActionResult } from "@/lib/actionResult";
import { requireSession } from "@/lib/authUser";
import {
  LABEL_LIMITS,
  normalizeLabelName,
  requireIdList,
  requireLabelColor,
  type LabelData,
} from "@/lib/labels";
import { requireBoardAccess, requireOwnedUserLabel } from "@/lib/ownership";
import { prisma } from "@/lib/prisma";

/*
 * Etiquetas del usuario para clasificar sus tableros en /boards.
 * Mismas reglas que las etiquetas de tablero (app/actions/labels.ts).
 */

/**
 * Crea una etiqueta al final de las del usuario y la devuelve.
 * Con `boardId` además se la asigna a ese tablero en la misma transacción (así la página
 * revalidada ya la trae asignada).
 */
export async function createUserLabel(
  name: string,
  color: string,
  boardId?: string
): Promise<ActionResult<LabelData>> {
  return runAction("Error al crear la etiqueta", async () => {
    const cleanName = normalizeLabelName(name);
    const cleanColor = requireLabelColor(color);
    const { userId } = await requireSession();
    // Viewer basta: la etiqueta es del usuario y no cambia nada del tablero
    const board = boardId === undefined ? null : (await requireBoardAccess(boardId, "viewer")).board;

    const label = await prisma.$transaction(async (tx) => {
      // Dos creaciones a la vez podrían saltarse el límite o repetir `order`
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;

      const count = await tx.userLabel.count({ where: { userId } });
      if (count >= LABEL_LIMITS.perUser) {
        throw new ActionError(`No puedes tener más de ${LABEL_LIMITS.perUser} etiquetas de tableros`);
      }
      const last = await tx.userLabel.findFirst({
        where: { userId },
        orderBy: { order: "desc" },
        select: { order: true },
      });
      return tx.userLabel.create({
        data: {
          userId,
          name: cleanName,
          color: cleanColor,
          order: last ? last.order + 1 : 0,
          ...(board && { boards: { create: { boardId: board.id } } }),
        },
        select: { id: true, name: true },
      });
    });

    revalidatePath("/boards");
    return { ...label, color: cleanColor };
  });
}

export async function updateUserLabel(
  labelId: string,
  name: string,
  color: string
): Promise<ActionResult> {
  return runAction("Error al actualizar la etiqueta", async () => {
    const cleanName = normalizeLabelName(name);
    const cleanColor = requireLabelColor(color);
    const label = await requireOwnedUserLabel(labelId);
    await prisma.userLabel.update({
      where: { id: label.id },
      data: { name: cleanName, color: cleanColor },
    });
    revalidatePath("/boards");
  });
}

/** Borra la etiqueta; sus asignaciones a tableros se borran en cascada. */
export async function deleteUserLabel(labelId: string): Promise<ActionResult> {
  return runAction("Error al borrar la etiqueta", async () => {
    const label = await requireOwnedUserLabel(labelId);
    await prisma.userLabel.delete({ where: { id: label.id } });
    revalidatePath("/boards");
  });
}

/**
 * Recibe el orden completo de las etiquetas del usuario y reescribe `order` de 0..n-1.
 * No revalida: la UI será optimista (ver reorderBoards).
 */
export async function reorderUserLabels(orderedIds: string[]): Promise<ActionResult> {
  return runAction("Error al reordenar las etiquetas", async () => {
    requireIdList(orderedIds);
    const { userId } = await requireSession();

    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR NO KEY UPDATE`;
      const current = await tx.userLabel.findMany({ where: { userId }, select: { id: true } });

      // Deben ser exactamente las etiquetas del usuario: ni ajenas, ni faltar ninguna
      const owned = new Set(current.map((l) => l.id));
      if (orderedIds.length !== owned.size || !orderedIds.every((id) => owned.has(id))) {
        throw new ActionError("Las etiquetas no están sincronizadas, recarga la página");
      }

      await tx.$executeRaw`
        UPDATE "UserLabel" AS l
        SET "order" = v.position - 1, "updatedAt" = NOW() AT TIME ZONE 'UTC'
        FROM unnest(${orderedIds}::text[]) WITH ORDINALITY AS v(id, position)
        WHERE l.id = v.id AND l."order" <> v.position - 1`;
    });
  });
}

/**
 * Pone o quita una etiqueta de un tablero. Idempotente.
 * No revalida: la UI es optimista (ver setCardLabel).
 */
export async function setBoardLabel(
  boardId: string,
  labelId: string,
  assigned: boolean
): Promise<ActionResult> {
  return runAction("Error al actualizar las etiquetas del tablero", async () => {
    if (typeof assigned !== "boolean") throw new ActionError("Datos inválidos");
    // La etiqueta es del usuario; del tablero basta con poder verlo (es una clasificación
    // personal que no cambia nada del tablero)
    const [{ board }, label] = await Promise.all([
      requireBoardAccess(boardId, "viewer"),
      requireOwnedUserLabel(labelId),
    ]);

    if (assigned) {
      await prisma.boardUserLabel.createMany({
        data: { boardId: board.id, labelId: label.id },
        skipDuplicates: true,
      });
    } else {
      await prisma.boardUserLabel.deleteMany({ where: { boardId: board.id, labelId: label.id } });
    }
  });
}
