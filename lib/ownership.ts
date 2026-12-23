import type { Prisma } from "@prisma/client";
import { ActionError, requireText } from "./actionResult";
import { requireSession } from "./authUser";
import { prisma } from "./prisma";

/*
 * Dos familias de funciones. Viven en lib/ y no en app/actions/ porque todo lo que
 * exporta un archivo "use server" se puede llamar desde el cliente.
 *
 * - requireOwnedBoard / requireOwnedUserLabel: devuelven el recurso solo si pertenece al
 *   usuario autenticado. Para lo que solo puede hacer el propietario (renombrar o borrar el
 *   tablero, miembros, invitaciones, visibilidad).
 * - requireBoardAccess y compañía (más abajo): admiten también a los colaboradores, según
 *   su rol. Son la ÚNICA fuente de las reglas de acceso: no repetirlas en otros sitios.
 */

export async function requireOwnedBoard(boardId: string) {
  const id = requireText(boardId, "El tablero es requerido");
  const { userId } = await requireSession();
  const board = await prisma.board.findFirst({ where: { id, ownerId: userId } });
  if (!board) throw new ActionError("Tablero no encontrado");
  return board;
}

/** Etiqueta de usuario (las que se ponen a los tableros en /boards). */
export async function requireOwnedUserLabel(labelId: string) {
  const id = requireText(labelId, "La etiqueta es requerida");
  const { userId } = await requireSession();
  const label = await prisma.userLabel.findFirst({ where: { id, userId } });
  if (!label) throw new ActionError("Etiqueta no encontrada");
  return label;
}

/*
 * Acceso colaborativo
 *
 * Roles: owner (Board.ownerId, sin fila en BoardMembership) > editor > viewer.
 * Quién ve un tablero:
 *   1. su propietario;
 *   2. un miembro que ya aceptó (joinedAt != null) con el rol de su membresía. Una
 *      invitación pendiente NO da acceso;
 *   3. si visibility = Workspace, los amigos aceptados del propietario, como viewer
 *      (un bloqueo o una solicitud sin aceptar no cuentan).
 * Quien no tiene acceso recibe el mismo "no encontrado" que si el id no existiera.
 */

export type BoardAccessRole = "owner" | "editor" | "viewer";

const ROLE_RANK: Record<BoardAccessRole, number> = { viewer: 1, editor: 2, owner: 3 };

/** ¿`role` llega al menos a `min`? */
export function hasRole(role: BoardAccessRole, min: BoardAccessRole) {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

/** Tableros que `userId` puede ver, con cualquier rol. Para usar en `where`. */
export function boardAccessWhere(userId: string): Prisma.BoardWhereInput {
  return {
    OR: [
      { ownerId: userId },
      { memberships: { some: { userId, joinedAt: { not: null } } } },
      {
        visibility: "Workspace",
        owner: {
          OR: [
            { friendshipsLow: { some: { userHighId: userId, status: "Accepted" } } },
            { friendshipsHigh: { some: { userLowId: userId, status: "Accepted" } } },
          ],
        },
      },
    ],
  };
}

/** Lo mínimo que hay que cargar de un tablero para saber qué rol tiene el usuario. */
export const roleSelect = (userId: string) =>
  ({
    ownerId: true,
    memberships: { where: { userId }, select: { role: true, joinedAt: true } },
  }) satisfies Prisma.BoardSelect;

type BoardForRole = {
  ownerId: string;
  memberships: { role: "Editor" | "Viewer"; joinedAt: Date | null }[];
};

/**
 * Rol de `userId` en un tablero ya filtrado con boardAccessWhere (por eso, si no es el
 * propietario ni miembro, solo puede ser viewer por la visibilidad Workspace).
 */
export function resolveRole(board: BoardForRole, userId: string): BoardAccessRole {
  if (board.ownerId === userId) return "owner";
  const membership = board.memberships[0];
  if (membership?.joinedAt) return membership.role === "Editor" ? "editor" : "viewer";
  return "viewer";
}

function assertRole(role: BoardAccessRole, min: BoardAccessRole) {
  if (!hasRole(role, min)) throw new ActionError("No tienes permiso para hacer esto");
}

/**
 * Tablero y rol de `userId`, o null si no tiene acceso. `userId` debe salir de la sesión.
 * También sirve para páginas y route handlers, que no lanzan ActionError.
 */
export async function getBoardAccess(boardId: string, userId: string) {
  const board = await prisma.board.findFirst({
    where: { id: boardId, ...boardAccessWhere(userId) },
    include: { memberships: roleSelect(userId).memberships },
  });
  if (!board) return null;
  const { memberships, ...rest } = board;
  return {
    board: rest,
    role: resolveRole({ ownerId: board.ownerId, memberships }, userId),
    // Miembro que ya aceptó (no solo "puede verlo" por la visibilidad Workspace)
    isMember: memberships[0]?.joinedAt != null,
  };
}

export async function requireBoardAccess(boardId: string, minRole: BoardAccessRole) {
  const id = requireText(boardId, "El tablero es requerido");
  const { userId } = await requireSession();
  const access = await getBoardAccess(id, userId);
  if (!access) throw new ActionError("Tablero no encontrado");
  assertRole(access.role, minRole);
  return { ...access, userId };
}

export async function requireListAccess(listId: string, minRole: BoardAccessRole) {
  const id = requireText(listId, "La lista es requerida");
  const { userId } = await requireSession();
  const list = await prisma.list.findFirst({
    where: { id, board: boardAccessWhere(userId) },
    include: { board: { select: roleSelect(userId) } },
  });
  if (!list) throw new ActionError("Lista no encontrada");
  const { board, ...rest } = list;
  const role = resolveRole(board, userId);
  assertRole(role, minRole);
  return { list: rest, role, userId };
}

/** Incluye la lista de la tarjeta (de ahí sale el boardId para revalidar). */
export async function requireCardAccess(cardId: string, minRole: BoardAccessRole) {
  const id = requireText(cardId, "La tarjeta es requerida");
  const { userId } = await requireSession();
  const card = await prisma.card.findFirst({
    where: { id, list: { board: boardAccessWhere(userId) } },
    include: { list: { include: { board: { select: roleSelect(userId) } } } },
  });
  if (!card) throw new ActionError("Tarjeta no encontrada");
  const { board, ...list } = card.list;
  const role = resolveRole(board, userId);
  assertRole(role, minRole);
  return { card: { ...card, list }, role, userId };
}

export async function requireLabelAccess(labelId: string, minRole: BoardAccessRole) {
  const id = requireText(labelId, "La etiqueta es requerida");
  const { userId } = await requireSession();
  const label = await prisma.label.findFirst({
    where: { id, board: boardAccessWhere(userId) },
    include: { board: { select: roleSelect(userId) } },
  });
  if (!label) throw new ActionError("Etiqueta no encontrada");
  const { board, ...rest } = label;
  const role = resolveRole(board, userId);
  assertRole(role, minRole);
  return { label: rest, role, userId };
}
