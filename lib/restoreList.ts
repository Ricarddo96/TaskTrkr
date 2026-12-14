import type { List, Prisma } from "@prisma/client";

/**
 * Restaura una lista archivada en su posición original (acotada a las listas activas).
 * No comprueba permisos: quien llama ya debe haber validado que la lista es del usuario.
 */
export async function restoreListInTx(tx: Prisma.TransactionClient, list: List) {
  const activeCount = await tx.list.count({
    where: { boardId: list.boardId, archived: false },
  });
  const position = Math.max(0, Math.min(list.order, activeCount));

  await tx.list.updateMany({
    where: { boardId: list.boardId, archived: false, order: { gte: position } },
    data: { order: { increment: 1 } },
  });
  await tx.list.update({
    where: { id: list.id },
    data: { archived: false, archivedAt: null, order: position },
  });
}
