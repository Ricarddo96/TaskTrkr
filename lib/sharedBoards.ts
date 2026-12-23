import { getDisplayName } from "@/app/components/profile/displayName";
import { boardAccessWhere, resolveRole, roleSelect, type BoardAccessRole } from "./ownership";
import { prisma } from "./prisma";

export interface SharedBoard {
  id: string;
  title: string;
  background: string | null;
  createdAt: Date;
  /** Nunca "owner": son tableros de otros */
  role: Exclude<BoardAccessRole, "owner">;
  ownerName: string;
}

/**
 * Tableros de otros usuarios a los que `userId` tiene acceso: como miembro que ya aceptó
 * o, si son Workspace, como amigo del propietario. Una invitación pendiente no cuenta.
 * `userId` debe salir de la sesión. Por título.
 */
export async function getSharedBoards(userId: string): Promise<SharedBoard[]> {
  const boards = await prisma.board.findMany({
    where: { AND: [{ ownerId: { not: userId } }, boardAccessWhere(userId)] },
    orderBy: [{ title: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      title: true,
      background: true,
      createdAt: true,
      // El email solo sirve para calcular el nombre visible: no sale de esta función
      owner: { select: { name: true, email: true } },
      ...roleSelect(userId),
    },
  });
  return boards.map((board) => ({
    id: board.id,
    title: board.title,
    background: board.background,
    createdAt: board.createdAt,
    role: resolveRole(board, userId) as SharedBoard["role"],
    ownerName: getDisplayName(board.owner.name, board.owner.email),
  }));
}
