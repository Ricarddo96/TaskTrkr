import type { Prisma } from "@prisma/client";
import { ActionError, requireText } from "./actionResult";
import { requireSession } from "./authUser";
import { getDisplayName } from "@/app/components/profile/displayName";
import { prisma } from "./prisma";

/*
 * Consultas y validaciones de amistad (modelo Friendship).
 * Viven en lib/ y no en app/actions/ porque todo lo que exporta un archivo
 * "use server" se puede llamar desde el cliente.
 *
 * - Las consultas (getRelation, areFriends...) reciben los dos ids: quien las llame
 *   debe sacar el propio de la sesión, nunca del cliente.
 * - Las funciones require* sacan el usuario de la sesión y lanzan un ActionError si la
 *   operación no está permitida.
 */

/** Cómo está la relación, vista desde el primer usuario. */
export type Relation =
  | "none"
  | "friends"
  | "request_sent"
  | "request_received"
  | "rejected_by_me"
  | "rejected_by_them"
  | "blocked_by_me"
  | "blocked_by_them";

/** Clave de la fila: los ids ordenados (lo exige el CHECK userLowId < userHighId). */
export function friendshipKey(userId: string, otherId: string) {
  const [userLowId, userHighId] = userId < otherId ? [userId, otherId] : [otherId, userId];
  return { userLowId, userHighId };
}

export async function getRelation(userId: string, otherId: string): Promise<Relation> {
  const friendship = await prisma.friendship.findUnique({
    where: { userLowId_userHighId: friendshipKey(userId, otherId) },
    select: { status: true, actionUserId: true },
  });
  if (!friendship) return "none";

  const mine = friendship.actionUserId === userId;
  switch (friendship.status) {
    case "Accepted":
      return "friends";
    case "Pending":
      return mine ? "request_sent" : "request_received";
    case "Rejected":
      return mine ? "rejected_by_me" : "rejected_by_them";
    case "blocked":
      return mine ? "blocked_by_me" : "blocked_by_them";
  }
}

export async function areFriends(userId: string, otherId: string) {
  return (await getRelation(userId, otherId)) === "friends";
}

/** Hay una solicitud sin responder entre los dos, la haya enviado cualquiera. */
export async function hasPendingRequest(userId: string, otherId: string) {
  const relation = await getRelation(userId, otherId);
  return relation === "request_sent" || relation === "request_received";
}

/*
 * Lecturas para las páginas. `userId` sale de requirePageSession, nunca del cliente.
 */

/**
 * Lo único que se lee de otro usuario. El email solo sirve para calcular el nombre visible
 * cuando no tiene nombre: nunca sale de este archivo.
 */
export const PUBLIC_USER = { id: true, name: true, email: true, avatarUpdatedAt: true } as const;

export interface PublicUser {
  id: string;
  /** Nombre del perfil o, si no tiene, la parte local del email */
  name: string;
  /** URL versionada del avatar, o null si no ha subido ninguno */
  avatarUrl: string | null;
}

export function toPublicUser(user: {
  id: string;
  name: string | null;
  email: string;
  avatarUpdatedAt: Date | null;
}): PublicUser {
  return {
    id: user.id,
    name: getDisplayName(user.name, user.email),
    avatarUrl: user.avatarUpdatedAt
      ? `/api/users/${user.id}/avatar?v=${user.avatarUpdatedAt.getTime()}`
      : null,
  };
}

export interface FriendRequest extends PublicUser {
  sentAt: Date;
}

/** Filas en las que participa el usuario, esté en el lado que esté. */
const involving = (userId: string) => ({ OR: [{ userLowId: userId }, { userHighId: userId }] });

const incomingWhere = (userId: string) => ({
  ...involving(userId),
  status: "Pending" as const,
  actionUserId: { not: userId },
});

/** Cada fila que cumple `where`, con los datos públicos del OTRO usuario; la más reciente primero. */
async function findRelated(userId: string, where: Prisma.FriendshipWhereInput) {
  const rows = await prisma.friendship.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      userLowId: true,
      createdAt: true,
      userLow: { select: PUBLIC_USER },
      userHigh: { select: PUBLIC_USER },
    },
  });
  return rows.map((row) => ({
    user: toPublicUser(row.userLowId === userId ? row.userHigh : row.userLow),
    createdAt: row.createdAt,
  }));
}

const toRequest = ({ user, createdAt }: { user: PublicUser; createdAt: Date }): FriendRequest => ({
  ...user,
  sentAt: createdAt,
});

/** Amigos por orden alfabético. */
export async function getFriends(userId: string): Promise<PublicUser[]> {
  const rows = await findRelated(userId, { ...involving(userId), status: "Accepted" });
  return rows.map((row) => row.user).sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export async function getIncomingRequests(userId: string): Promise<FriendRequest[]> {
  return (await findRelated(userId, incomingWhere(userId))).map(toRequest);
}

export async function getSentRequests(userId: string): Promise<FriendRequest[]> {
  const where = { ...involving(userId), status: "Pending" as const, actionUserId: userId };
  return (await findRelated(userId, where)).map(toRequest);
}

/** Solo a quienes ha bloqueado el usuario: quién le ha bloqueado a él no se muestra. */
export async function getBlockedUsers(userId: string): Promise<PublicUser[]> {
  const where = { ...involving(userId), status: "blocked" as const, actionUserId: userId };
  return (await findRelated(userId, where)).map((row) => row.user);
}

export interface FriendsData {
  friends: PublicUser[];
  incoming: FriendRequest[];
  sent: FriendRequest[];
  blocked: PublicUser[];
}

/** Todo lo que muestra el panel de amigos. */
export async function getFriendsData(userId: string): Promise<FriendsData> {
  const [friends, incoming, sent, blocked] = await Promise.all([
    getFriends(userId),
    getIncomingRequests(userId),
    getSentRequests(userId),
    getBlockedUsers(userId),
  ]);
  return { friends, incoming, sent, blocked };
}

/**
 * Usuario con ese email exacto, o null. Quien te ha bloqueado aparece como inexistente.
 * No aplica el límite de búsquedas: eso es cosa de la Server Action.
 */
export async function findUserByEmail(viewerId: string, email: string): Promise<PublicUser | null> {
  const user = await prisma.user.findUnique({ where: { email }, select: PUBLIC_USER });
  if (!user || (await getRelation(viewerId, user.id)) === "blocked_by_them") return null;
  return toPublicUser(user);
}

/** Lo ve cualquiera que pueda encontrar al usuario: todos menos a quienes ha bloqueado. */
export async function canSeeAvatar(viewerId: string, ownerId: string) {
  return viewerId === ownerId || (await getRelation(viewerId, ownerId)) !== "blocked_by_them";
}

/** Solicitudes recibidas sin responder (p. ej. para un contador en la barra). */
export async function countIncomingRequests(userId: string) {
  return prisma.friendship.count({ where: incomingWhere(userId) });
}

/** Base de las validaciones: sesión, id recibido del cliente y relación actual. */
async function loadRelation(targetId: string) {
  const otherId = requireText(targetId, "El usuario es requerido");
  const { userId } = await requireSession();
  if (otherId === userId) throw new ActionError("No puedes hacer esto contigo mismo");
  return {
    userId,
    otherId,
    key: friendshipKey(userId, otherId),
    relation: await getRelation(userId, otherId),
  };
}

/** Sin fila previa, el id puede no corresponder a ningún usuario. */
async function requireExistingUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!user) throw new ActionError("Usuario no encontrado");
}

/**
 * Se puede enviar si no hay relación o si fui yo quien rechazó la anterior.
 * Con "rejected_by_me" la fila ya existe: hay que actualizarla, no crearla.
 */
export async function requireCanSendRequest(targetId: string) {
  const context = await loadRelation(targetId);
  switch (context.relation) {
    case "none":
      await requireExistingUser(context.otherId);
      return context;
    case "rejected_by_me":
      return context;
    case "friends":
      throw new ActionError("Ya sois amigos");
    case "request_sent":
      throw new ActionError("Ya has enviado una solicitud a este usuario");
    case "request_received":
      throw new ActionError("Este usuario ya te ha enviado una solicitud");
    case "blocked_by_me":
      throw new ActionError("Desbloquea a este usuario antes de enviarle una solicitud");
    case "rejected_by_them":
    case "blocked_by_them":
      // Mismo mensaje en los dos casos: no revela que te han bloqueado
      throw new ActionError("No puedes enviar una solicitud a este usuario");
  }
}

/** Para aceptar o rechazar. */
export async function requireIncomingRequest(targetId: string) {
  const context = await loadRelation(targetId);
  if (context.relation !== "request_received") throw new ActionError("Solicitud no encontrada");
  return context;
}

/** Para cancelar una solicitud propia. */
export async function requireOutgoingRequest(targetId: string) {
  const context = await loadRelation(targetId);
  if (context.relation !== "request_sent") throw new ActionError("Solicitud no encontrada");
  return context;
}

/** Para eliminar a un amigo, y para lo que más adelante solo puedan hacer los amigos. */
export async function requireFriend(targetId: string) {
  const context = await loadRelation(targetId);
  if (context.relation !== "friends") throw new ActionError("No sois amigos");
  return context;
}

/**
 * Se puede bloquear desde cualquier estado, salvo que ya haya un bloqueo.
 * Si es del otro usuario no se puede sobrescribir: solo hay una fila por pareja.
 */
export async function requireCanBlock(targetId: string) {
  const context = await loadRelation(targetId);
  if (context.relation === "blocked_by_me") throw new ActionError("Ya has bloqueado a este usuario");
  if (context.relation === "blocked_by_them") {
    throw new ActionError("No puedes bloquear a este usuario");
  }
  if (context.relation === "none") await requireExistingUser(context.otherId);
  return context;
}

/** Para desbloquear: solo puede quien bloqueó. */
export async function requireBlockedByMe(targetId: string) {
  const context = await loadRelation(targetId);
  if (context.relation !== "blocked_by_me") throw new ActionError("No has bloqueado a este usuario");
  return context;
}
