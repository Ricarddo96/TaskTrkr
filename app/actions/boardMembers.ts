"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireSession } from "@/lib/authUser";
import {
  broaderRole,
  generateInviteToken,
  hashToken,
  INVALID_INVITE_LINK,
  isBlockedBetween,
  MAX_INVITE_ATTEMPTS,
  MAX_MEMBERS,
  requireMemberRole,
  requireVisibility,
} from "@/lib/boardMembers";
import { INVITE_LINK_DAYS } from "@/lib/inviteLinkConfig";
import { publishBoardEvent } from "@/lib/boardEvents";
import { requireOwnedBoard } from "@/lib/ownership";
import { prisma } from "@/lib/prisma";
import { consumeAttempt } from "@/lib/rateLimit";

/*
 * Miembros e invitaciones. Lo que cambia quién participa (invitar, roles, quitar, enlaces,
 * visibilidad) es solo del propietario; cada usuario decide por sí mismo aceptar, rechazar
 * o salir. Para buscar a alguien por email se usa searchUserByEmail (friendship.ts), que ya
 * limita las búsquedas.
 *
 * Como en friendship.ts, las escrituras repiten la condición en su `where`: la fila puede
 * cambiar entre la comprobación y la escritura.
 */

const CHANGED = "La invitación ha cambiado, vuelve a intentarlo";

/** El tablero (panel y página) y /boards (tableros compartidos e invitaciones). */
function revalidateBoard(boardId: string) {
  revalidatePath(`/boards/${boardId}`);
  revalidatePath("/boards");
}

const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

async function requireRoomForMember(boardId: string) {
  const count = await prisma.boardMembership.count({ where: { boardId } });
  if (count >= MAX_MEMBERS) {
    throw new ActionError(`Un tablero no puede tener más de ${MAX_MEMBERS} miembros e invitaciones`);
  }
}

// ───────────────────────── Propietario ─────────────────────────

/** Invita a un usuario (que aparece como invitación pendiente hasta que la acepte). */
export async function inviteMember(
  boardId: string,
  targetUserId: string,
  role: string
): Promise<ActionResult> {
  return runAction("Error al invitar al usuario", async () => {
    const cleanRole = requireMemberRole(role);
    const targetId = requireText(targetUserId, "El usuario es requerido");
    const board = await requireOwnedBoard(boardId);

    if (targetId === board.ownerId) throw new ActionError("Ya eres el propietario del tablero");
    const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
    if (!target) throw new ActionError("Usuario no encontrado");
    // Mismo mensaje si me ha bloqueado que si yo le he bloqueado: no revela el bloqueo
    if (await isBlockedBetween(board.ownerId, targetId)) {
      throw new ActionError("No puedes invitar a este usuario");
    }

    const existing = await prisma.boardMembership.findUnique({
      where: { boardId_userId: { boardId: board.id, userId: targetId } },
      select: { joinedAt: true },
    });
    if (existing) {
      throw new ActionError(
        existing.joinedAt ? "Ya es miembro del tablero" : "Ya tiene una invitación pendiente"
      );
    }
    await requireRoomForMember(board.id);

    try {
      await prisma.boardMembership.create({
        data: { boardId: board.id, userId: targetId, role: cleanRole, invitedById: board.ownerId },
      });
    } catch (error) {
      if (isDuplicate(error)) throw new ActionError(CHANGED);
      throw error;
    }
    revalidateBoard(board.id);
    await publishBoardEvent(board.id, "members", board.ownerId);
  });
}

export async function changeMemberRole(
  boardId: string,
  memberId: string,
  role: string
): Promise<ActionResult> {
  return runAction("Error al cambiar el rol", async () => {
    const cleanRole = requireMemberRole(role);
    const userId = requireText(memberId, "El usuario es requerido");
    const board = await requireOwnedBoard(boardId);
    const { count } = await prisma.boardMembership.updateMany({
      where: { boardId: board.id, userId },
      data: { role: cleanRole },
    });
    if (count === 0) throw new ActionError("Miembro no encontrado");
    revalidateBoard(board.id);
    await publishBoardEvent(board.id, "members", board.ownerId);
  });
}

/** Expulsa a un miembro o cancela una invitación pendiente. */
export async function removeMember(boardId: string, memberId: string): Promise<ActionResult> {
  return runAction("Error al quitar al miembro", async () => {
    const userId = requireText(memberId, "El usuario es requerido");
    const board = await requireOwnedBoard(boardId);
    const { count } = await prisma.boardMembership.deleteMany({
      where: { boardId: board.id, userId },
    });
    if (count === 0) throw new ActionError("Miembro no encontrado");
    revalidateBoard(board.id);
    await publishBoardEvent(board.id, "members", board.ownerId);
  });
}

export async function setBoardVisibility(
  boardId: string,
  visibility: string
): Promise<ActionResult> {
  return runAction("Error al cambiar la visibilidad", async () => {
    const clean = requireVisibility(visibility);
    const board = await requireOwnedBoard(boardId);
    await prisma.board.update({ where: { id: board.id }, data: { visibility: clean } });
    revalidateBoard(board.id);
    await publishBoardEvent(board.id, "board", board.ownerId);
  });
}

/**
 * Crea un enlace de invitación. El token en claro solo se devuelve aquí: en la BD queda
 * su hash, así que no se puede volver a ver (si se pierde, se revoca y se crea otro).
 */
export async function createInviteLink(
  boardId: string,
  role: string,
  days: number,
  maxUses?: number | null
): Promise<ActionResult<{ id: string; token: string; expiresAt: Date }>> {
  return runAction("Error al crear el enlace", async () => {
    const cleanRole = requireMemberRole(role);
    if (!(INVITE_LINK_DAYS as readonly number[]).includes(days)) {
      throw new ActionError("Duración no válida");
    }
    if (maxUses != null && (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 100)) {
      throw new ActionError("Límite de usos no válido");
    }
    const board = await requireOwnedBoard(boardId);

    const token = generateInviteToken();
    const invite = await prisma.boardInvite.create({
      data: {
        boardId: board.id,
        tokenHash: hashToken(token),
        role: cleanRole,
        createdById: board.ownerId,
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        maxUses: maxUses ?? null,
      },
      select: { id: true, expiresAt: true },
    });
    revalidatePath(`/boards/${board.id}`);
    return { ...invite, token };
  });
}

export async function revokeInviteLink(boardId: string, inviteId: string): Promise<ActionResult> {
  return runAction("Error al revocar el enlace", async () => {
    const id = requireText(inviteId, "El enlace es requerido");
    const board = await requireOwnedBoard(boardId);
    const { count } = await prisma.boardInvite.updateMany({
      where: { id, boardId: board.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new ActionError("Enlace no encontrado");
    revalidatePath(`/boards/${board.id}`);
  });
}

// ───────────────────────── Cada usuario, por sí mismo ─────────────────────────

/** Acepta una invitación pendiente: desde ese momento tiene acceso con el rol invitado. */
export async function acceptInvitation(boardId: string): Promise<ActionResult> {
  return runAction("Error al aceptar la invitación", async () => {
    const id = requireText(boardId, "El tablero es requerido");
    const { userId } = await requireSession();
    const { count } = await prisma.boardMembership.updateMany({
      where: { boardId: id, userId, joinedAt: null },
      data: { joinedAt: new Date() },
    });
    if (count === 0) throw new ActionError("Invitación no encontrada");
    revalidateBoard(id);
    await publishBoardEvent(id, "members", userId);
  });
}

export async function declineInvitation(boardId: string): Promise<ActionResult> {
  return runAction("Error al rechazar la invitación", async () => {
    const id = requireText(boardId, "El tablero es requerido");
    const { userId } = await requireSession();
    const { count } = await prisma.boardMembership.deleteMany({
      where: { boardId: id, userId, joinedAt: null },
    });
    if (count === 0) throw new ActionError("Invitación no encontrada");
    revalidateBoard(id);
    await publishBoardEvent(id, "members", userId);
  });
}

/** Un miembro deja el tablero. El propietario no puede: no tiene fila de membresía. */
export async function leaveBoard(boardId: string): Promise<ActionResult> {
  return runAction("Error al salir del tablero", async () => {
    const id = requireText(boardId, "El tablero es requerido");
    const { userId } = await requireSession();
    const { count } = await prisma.boardMembership.deleteMany({
      where: { boardId: id, userId, joinedAt: { not: null } },
    });
    if (count === 0) throw new ActionError("No eres miembro de este tablero");
    revalidateBoard(id);
    await publishBoardEvent(id, "members", userId);
  });
}

/**
 * Usa un enlace de invitación y devuelve el tablero al que se ha unido.
 * Idempotente para quien ya es propietario o miembro: no gasta un uso del enlace.
 * Cualquier fallo del enlace (no existe, revocado, caducado, agotado, bloqueo) da el mismo
 * mensaje: no revela cuál ha sido.
 */
export async function acceptInviteLink(token: string): Promise<ActionResult<{ boardId: string }>> {
  return runAction("Error al unirse al tablero", async () => {
    const raw = requireText(token, INVALID_INVITE_LINK);
    const { userId } = await requireSession();
    await consumeAttempt(`invite:${userId}`, MAX_INVITE_ATTEMPTS, "Demasiados intentos.");

    const tokenHash = hashToken(raw);
    const boardId = await prisma.$transaction(async (tx) => {
      // Dos personas usando el último uso del enlace a la vez: la segunda espera y lo ve agotado
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "BoardInvite" WHERE "tokenHash" = ${tokenHash} FOR NO KEY UPDATE`;
      if (!locked[0]) throw new ActionError(INVALID_INVITE_LINK);
      const invite = await tx.boardInvite.findUniqueOrThrow({
        where: { id: locked[0].id },
        include: { board: { select: { ownerId: true } } },
      });
      if (invite.revokedAt || invite.expiresAt <= new Date()) {
        throw new ActionError(INVALID_INVITE_LINK);
      }

      const { boardId, board } = invite;
      if (board.ownerId === userId) return boardId;
      const membership = await tx.boardMembership.findUnique({
        where: { boardId_userId: { boardId, userId } },
      });
      if (membership?.joinedAt) return boardId;

      if (invite.maxUses !== null && invite.uses >= invite.maxUses) {
        throw new ActionError(INVALID_INVITE_LINK);
      }
      if (await isBlockedBetween(board.ownerId, userId)) {
        throw new ActionError(INVALID_INVITE_LINK);
      }

      if (membership) {
        // Tenía una invitación pendiente: se acepta con el rol más amplio de las dos
        await tx.boardMembership.update({
          where: { boardId_userId: { boardId, userId } },
          data: { joinedAt: new Date(), role: broaderRole(membership.role, invite.role) },
        });
      } else {
        const count = await tx.boardMembership.count({ where: { boardId } });
        if (count >= MAX_MEMBERS) throw new ActionError(INVALID_INVITE_LINK);
        await tx.boardMembership.create({
          data: {
            boardId,
            userId,
            role: invite.role,
            invitedById: invite.createdById,
            joinedAt: new Date(),
          },
        });
      }
      await tx.boardInvite.update({ where: { id: invite.id }, data: { uses: { increment: 1 } } });
      return boardId;
    });

    revalidateBoard(boardId);
    await publishBoardEvent(boardId, "members", userId);
    return { boardId };
  });
}
