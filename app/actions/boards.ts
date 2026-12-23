"use server";
import { revalidatePath } from "next/cache";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { requireSession } from "@/lib/authUser";
import { getBoardBackgrounds } from "@/lib/boardBackgrounds";
import { publishBoardEvent } from "@/lib/boardEvents";
import { requireBoardAccess, requireOwnedBoard } from "@/lib/ownership";
import { prisma } from "@/lib/prisma";

export async function createBoard(title: string): Promise<ActionResult> {
  return runAction("Error al crear el tablero", async () => {
    const { userId } = await requireSession();
    const cleanTitle = requireText(title, "El título es requerido");

    // El nuevo board se coloca al final
    const lastBoard = await prisma.board.findFirst({
      where: { ownerId: userId },
      orderBy: { order: "desc" },
      select: { order: true },
    });
    await prisma.board.create({
      data: {
        title: cleanTitle,
        ownerId: userId,
        order: lastBoard ? lastBoard.order + 1 : 0,
      },
    });
    revalidatePath("/boards");
  });
}

export async function updateBoard(boardId: string, title: string): Promise<ActionResult> {
  return runAction("Error al actualizar el tablero", async () => {
    const cleanTitle = requireText(title, "El título es requerido");
    const board = await requireOwnedBoard(boardId);
    await prisma.board.update({ where: { id: board.id }, data: { title: cleanTitle } });
    revalidatePath("/boards");
    await publishBoardEvent(board.id, "board", board.ownerId);
  });
}

/**
 * Solo acepta archivos de la carpeta de fondos.
 *
 * No revalida: la UI ya es optimista, y una respuesta con datos del servidor podría
 * pisar una tarjeta arrastrada mientras esta acción estaba en curso.
 */
export async function updateBoardBackground(
  boardId: string,
  background: string
): Promise<ActionResult> {
  return runAction("Error al cambiar el fondo", async () => {
    // Editor: el fondo es parte del aspecto compartido del tablero
    const { board, userId } = await requireBoardAccess(boardId, "editor");
    const available = await getBoardBackgrounds();
    if (!available.includes(background)) throw new ActionError("Fondo no válido");
    await prisma.board.update({ where: { id: board.id }, data: { background } });
    await publishBoardEvent(board.id, "board", userId);
  });
}

export async function deleteBoard(boardId: string): Promise<ActionResult> {
  return runAction("Error al borrar el tablero", async () => {
    const board = await requireOwnedBoard(boardId);
    // Sin evento: se borran con el tablero. Quienes lo tengan abierto lo notan en la
    // siguiente comprobación de acceso de su conexión en vivo (lib/boardEvents.ts)
    await prisma.board.delete({ where: { id: board.id } });
    revalidatePath("/boards");
  });
}

/**
 * Recibe el orden completo de los tableros del usuario (son pocos), así el servidor
 * reescribe `order` de 0..n-1 y nunca quedan huecos ni duplicados.
 *
 * No revalida: la UI ya es optimista, y una respuesta con datos del servidor podría
 * pisar un segundo arrastre hecho mientras esta acción estaba en curso.
 */
export async function reorderBoards(orderedIds: string[]): Promise<ActionResult> {
  return runAction("Error al reordenar los tableros", async () => {
    const { userId } = await requireSession();

    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length === 0 ||
      !orderedIds.every((id) => typeof id === "string") ||
      new Set(orderedIds).size !== orderedIds.length
    ) {
      throw new ActionError("Datos inválidos");
    }

    const userBoards = await prisma.board.findMany({
      where: { ownerId: userId },
      select: { id: true },
    });

    // Deben ser exactamente los tableros del usuario: ni ajenos, ni faltar ninguno
    const owned = new Set(userBoards.map((b) => b.id));
    if (orderedIds.length !== owned.size || !orderedIds.every((id) => owned.has(id))) {
      throw new ActionError("La lista de tableros no está sincronizada, recarga la página");
    }

    await prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.board.update({ where: { id }, data: { order: index } })
      )
    );
  });
}
