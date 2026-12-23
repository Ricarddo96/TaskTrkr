import { createHash, randomBytes } from "node:crypto";
import type { BoardRole, BoardVisibility } from "@prisma/client";
import { ActionError } from "./actionResult";
import { getRelation, PUBLIC_USER, toPublicUser, type PublicUser } from "./friendship";
import { prisma } from "./prisma";

/*
 * Miembros e invitaciones de un tablero: constantes, validaciones y lecturas para las
 * páginas. Las escrituras están en app/actions/boardMembers.ts.
 * Viven en lib/ y no en app/actions/ porque todo lo que exporta un archivo "use server"
 * se puede llamar desde el cliente.
 */

/** Miembros + invitaciones pendientes por tablero (límite blando: no es atómico). */
export const MAX_MEMBERS = 50;
export { INVITE_LINK_DAYS } from "./inviteLinkConfig";
/** Intentos de usar enlaces de invitación cada 15 minutos. */
export const MAX_INVITE_ATTEMPTS = 20;

export const INVALID_INVITE_LINK = "El enlace no es válido o ha caducado";

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const generateInviteToken = () => randomBytes(32).toString("base64url");

export function requireMemberRole(role: unknown): BoardRole {
  if (role !== "Editor" && role !== "Viewer") throw new ActionError("Rol no válido");
  return role;
}

export function requireVisibility(value: unknown): BoardVisibility {
  if (value !== "Private" && value !== "Workspace") throw new ActionError("Visibilidad no válida");
  return value;
}

/** Entre el propietario y el usuario hay un bloqueo, lo haya puesto quien lo haya puesto. */
export async function isBlockedBetween(userId: string, otherId: string) {
  const relation = await getRelation(userId, otherId);
  return relation === "blocked_by_me" || relation === "blocked_by_them";
}

/** El más permisivo de los dos roles (para combinar una invitación pendiente con un enlace). */
export const broaderRole = (a: BoardRole, b: BoardRole): BoardRole =>
  a === "Editor" || b === "Editor" ? "Editor" : "Viewer";

export interface BoardMember extends PublicUser {
  role: BoardRole;
  joinedAt: Date;
}
export interface PendingMember extends PublicUser {
  role: BoardRole;
  invitedAt: Date;
}
export interface InviteLink {
  id: string;
  role: BoardRole;
  expiresAt: Date;
  maxUses: number | null;
  uses: number;
}

export interface MembersData {
  owner: PublicUser;
  members: BoardMember[];
  visibility: BoardVisibility;
  /** Solo para el propietario: a quién ha invitado y los enlaces vigentes */
  pending: PendingMember[];
  links: InviteLink[];
}

/**
 * Todo lo que muestra el panel de miembros. Quien llama ya ha comprobado que el usuario es
 * el propietario o un miembro (los que solo ven el tablero por Workspace no ven la lista).
 * Invitaciones pendientes y enlaces solo se leen si `isOwner`.
 */
export async function getMembersData(boardId: string, isOwner: boolean): Promise<MembersData> {
  const userSelect = { select: PUBLIC_USER } as const;
  const [board, members, pending, links] = await Promise.all([
    prisma.board.findUniqueOrThrow({
      where: { id: boardId },
      select: { visibility: true, owner: userSelect },
    }),
    prisma.boardMembership.findMany({
      where: { boardId, joinedAt: { not: null } },
      orderBy: { joinedAt: "asc" },
      select: { role: true, joinedAt: true, user: userSelect },
    }),
    isOwner
      ? prisma.boardMembership.findMany({
          where: { boardId, joinedAt: null },
          orderBy: { invitedAt: "asc" },
          select: { role: true, invitedAt: true, user: userSelect },
        })
      : [],
    isOwner
      ? prisma.boardInvite.findMany({
          where: { boardId, revokedAt: null, expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
          select: { id: true, role: true, expiresAt: true, maxUses: true, uses: true },
        })
      : [],
  ]);

  return {
    owner: toPublicUser(board.owner),
    visibility: board.visibility,
    members: members.map((m) => ({ ...toPublicUser(m.user), role: m.role, joinedAt: m.joinedAt! })),
    pending: pending.map((m) => ({ ...toPublicUser(m.user), role: m.role, invitedAt: m.invitedAt })),
    // Un enlace agotado ya no sirve: no se enseña
    links: links.filter((l) => l.maxUses === null || l.uses < l.maxUses),
  };
}

export interface PendingInvitation {
  boardId: string;
  title: string;
  role: BoardRole;
  invitedAt: Date;
  /** Quién invitó (null si borró su cuenta) */
  invitedBy: string | null;
}

/** Invitaciones sin responder de `userId` (sale de la sesión), la más reciente primero. */
export async function getPendingInvitations(userId: string): Promise<PendingInvitation[]> {
  const rows = await prisma.boardMembership.findMany({
    where: { userId, joinedAt: null },
    orderBy: { invitedAt: "desc" },
    select: {
      role: true,
      invitedAt: true,
      board: { select: { id: true, title: true } },
      invitedBy: { select: PUBLIC_USER },
    },
  });
  return rows.map((row) => ({
    boardId: row.board.id,
    title: row.board.title,
    role: row.role,
    invitedAt: row.invitedAt,
    invitedBy: row.invitedBy ? toPublicUser(row.invitedBy).name : null,
  }));
}

/** Cuántas invitaciones sin responder tiene `userId` (para el aviso de la barra lateral). */
export function countPendingInvitations(userId: string) {
  return prisma.boardMembership.count({ where: { userId, joinedAt: null } });
}

export interface InvitePreview {
  boardId: string;
  title: string;
  role: BoardRole;
  ownerName: string;
}

/** Lo que enseña la página /invite/[token] antes de aceptar. null si no sirve el enlace. */
export async function getInvitePreview(token: string): Promise<InvitePreview | null> {
  const invite = await prisma.boardInvite.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      role: true,
      revokedAt: true,
      expiresAt: true,
      maxUses: true,
      uses: true,
      board: { select: { id: true, title: true, owner: { select: PUBLIC_USER } } },
    },
  });
  if (!invite || invite.revokedAt || invite.expiresAt <= new Date()) return null;
  if (invite.maxUses !== null && invite.uses >= invite.maxUses) return null;
  return {
    boardId: invite.board.id,
    title: invite.board.title,
    role: invite.role,
    ownerName: toPublicUser(invite.board.owner).name,
  };
}
