import { ActionError, requireText } from "./actionResult";
import { requireSession } from "./authUser";
import { prisma } from "./prisma";

/*
 * Devuelven el recurso solo si pertenece al usuario autenticado.
 * Viven en lib/ y no en app/actions/ porque todo lo que exporta un archivo
 * "use server" se puede llamar desde el cliente.
 */

export async function requireOwnedBoard(boardId: string) {
  const id = requireText(boardId, "El tablero es requerido");
  const { userId } = await requireSession();
  const board = await prisma.board.findFirst({ where: { id, ownerId: userId } });
  if (!board) throw new ActionError("Tablero no encontrado");
  return board;
}

export async function requireOwnedList(listId: string) {
  const id = requireText(listId, "La lista es requerida");
  const { userId } = await requireSession();
  const list = await prisma.list.findFirst({
    where: { id, board: { ownerId: userId } },
  });
  if (!list) throw new ActionError("Lista no encontrada");
  return list;
}

/** Incluye la lista de la tarjeta (de ahí sale el boardId para revalidar). */
export async function requireOwnedCard(cardId: string) {
  const id = requireText(cardId, "La tarjeta es requerida");
  const { userId } = await requireSession();
  const card = await prisma.card.findFirst({
    where: { id, list: { board: { ownerId: userId } } },
    include: { list: true },
  });
  if (!card) throw new ActionError("Tarjeta no encontrada");
  return card;
}

export async function requireOwnedLabel(labelId: string) {
  const id = requireText(labelId, "La etiqueta es requerida");
  const { userId } = await requireSession();
  const label = await prisma.label.findFirst({
    where: { id, board: { ownerId: userId } },
  });
  if (!label) throw new ActionError("Etiqueta no encontrada");
  return label;
}

/** Etiqueta de usuario (las que se ponen a los tableros en /boards). */
export async function requireOwnedUserLabel(labelId: string) {
  const id = requireText(labelId, "La etiqueta es requerida");
  const { userId } = await requireSession();
  const label = await prisma.userLabel.findFirst({ where: { id, userId } });
  if (!label) throw new ActionError("Etiqueta no encontrada");
  return label;
}
