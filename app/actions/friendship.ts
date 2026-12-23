"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireSession } from "@/lib/authUser";
import {
  findUserByEmail,
  type PublicUser,
  requireBlockedByMe,
  requireCanBlock,
  requireCanSendRequest,
  requireFriend,
  requireIncomingRequest,
  requireOutgoingRequest,
} from "@/lib/friendship";
import { prisma } from "@/lib/prisma";
import { consumeSearchAttempt } from "@/lib/searchRateLimit";

/*
 * La guarda (lib/friendship.ts) da el mensaje de error, pero la fila puede cambiar entre la
 * comprobación y la escritura. Por eso cada escritura repite la condición en su `where`
 * y, si ya no se cumple, no toca nada.
 */

const CHANGED = "La relación ha cambiado, vuelve a intentarlo";

/** La fila ya existe: otra petición la ha creado antes. */
const isDuplicate = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

function requireChanged({ count }: { count: number }) {
  if (count === 0) throw new ActionError(CHANGED);
}

/** El panel de amigos está en /boards y en cada tablero. */
function revalidateFriends() {
  revalidatePath("/boards");
  revalidatePath("/boards/[id]", "page");
}

/** Busca por email exacto. `data` es null si no hay nadie que se pueda mostrar. */
export async function searchUserByEmail(email: string): Promise<ActionResult<PublicUser | null>> {
  return runAction("Error al buscar el usuario", async () => {
    const cleanEmail = requireText(email, "El email es requerido");
    const { userId } = await requireSession();
    await consumeSearchAttempt(userId);

    const user = await findUserByEmail(userId, cleanEmail);
    if (user?.id === userId) throw new ActionError("Ese es tu propio email");
    return user;
  });
}

export async function sendFriendRequest(targetId: string): Promise<ActionResult> {
  return runAction("Error al enviar la solicitud", async () => {
    const { userId, key, relation } = await requireCanSendRequest(targetId);

    if (relation === "rejected_by_me") {
      // Se reutiliza la fila del rechazo; la solicitud es nueva, así que también su fecha
      requireChanged(
        await prisma.friendship.updateMany({
          where: { ...key, status: "Rejected", actionUserId: userId },
          data: { status: "Pending", createdAt: new Date() },
        })
      );
    } else {
      try {
        await prisma.friendship.create({ data: { ...key, actionUserId: userId } });
      } catch (error) {
        // P. ej. los dos se envían la solicitud a la vez
        if (isDuplicate(error)) throw new ActionError(CHANGED);
        throw error;
      }
    }
    revalidateFriends();
  });
}

export async function acceptFriendRequest(requesterId: string): Promise<ActionResult> {
  return runAction("Error al aceptar la solicitud", async () => {
    const { userId, otherId, key } = await requireIncomingRequest(requesterId);
    requireChanged(
      await prisma.friendship.updateMany({
        where: { ...key, status: "Pending", actionUserId: otherId },
        data: { status: "Accepted", actionUserId: userId },
      })
    );
    revalidateFriends();
  });
}

export async function rejectFriendRequest(requesterId: string): Promise<ActionResult> {
  return runAction("Error al rechazar la solicitud", async () => {
    const { userId, otherId, key } = await requireIncomingRequest(requesterId);
    requireChanged(
      await prisma.friendship.updateMany({
        where: { ...key, status: "Pending", actionUserId: otherId },
        data: { status: "Rejected", actionUserId: userId },
      })
    );
    revalidateFriends();
  });
}

export async function cancelFriendRequest(targetId: string): Promise<ActionResult> {
  return runAction("Error al cancelar la solicitud", async () => {
    const { userId, key } = await requireOutgoingRequest(targetId);
    requireChanged(
      await prisma.friendship.deleteMany({
        where: { ...key, status: "Pending", actionUserId: userId },
      })
    );
    revalidateFriends();
  });
}

export async function removeFriend(friendId: string): Promise<ActionResult> {
  return runAction("Error al eliminar al amigo", async () => {
    const { key } = await requireFriend(friendId);
    requireChanged(await prisma.friendship.deleteMany({ where: { ...key, status: "Accepted" } }));
    revalidateFriends();
  });
}

export async function blockUser(targetId: string): Promise<ActionResult> {
  return runAction("Error al bloquear al usuario", async () => {
    const { userId, key } = await requireCanBlock(targetId);
    const block = { status: "blocked", actionUserId: userId } as const;

    // Vale para cualquier estado, pero nunca sobrescribe un bloqueo ya puesto
    const { count } = await prisma.friendship.updateMany({
      where: { ...key, status: { not: "blocked" } },
      data: block,
    });
    if (count === 0) {
      try {
        await prisma.friendship.create({ data: { ...key, ...block } });
      } catch (error) {
        // La fila existe y ya está bloqueada
        if (isDuplicate(error)) throw new ActionError(CHANGED);
        throw error;
      }
    }
    revalidateFriends();
  });
}

export async function unblockUser(targetId: string): Promise<ActionResult> {
  return runAction("Error al desbloquear al usuario", async () => {
    const { userId, key } = await requireBlockedByMe(targetId);
    requireChanged(
      await prisma.friendship.deleteMany({
        where: { ...key, status: "blocked", actionUserId: userId },
      })
    );
    revalidateFriends();
  });
}
