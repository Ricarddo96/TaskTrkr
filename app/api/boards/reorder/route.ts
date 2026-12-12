import { prisma } from "@/lib/prisma";
import { verifyToken } from "@/lib/jwt";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";

/**
 * PUT /api/boards/reorder
 * Body: { orderedIds: string[] } → el orden completo de los tableros del usuario.
 *
 * Se envía la lista completa (los tableros por usuario son pocos), así el servidor
 * reescribe `order` de 0..n-1 y nunca quedan huecos ni duplicados.
 */
export async function PUT(request: Request) {
  try {
    const token = (await cookies()).get("token")?.value;
    if (!token) {
      return NextResponse.json({ error: "Token no proporcionado" }, { status: 401 });
    }
    const decoded = verifyToken(token);
    if (!decoded) {
      return NextResponse.json({ error: "Token inválido o expirado" }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const orderedIds: unknown = body?.orderedIds;

    if (
      !Array.isArray(orderedIds) ||
      orderedIds.length === 0 ||
      !orderedIds.every((id) => typeof id === "string") ||
      new Set(orderedIds).size !== orderedIds.length
    ) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }

    const userBoards = await prisma.board.findMany({
      where: { ownerId: decoded.userId },
      select: { id: true },
    });

    // Deben ser exactamente los tableros del usuario: ni ajenos, ni faltar ninguno
    const owned = new Set(userBoards.map((b) => b.id));
    if (
      orderedIds.length !== owned.size ||
      !orderedIds.every((id: string) => owned.has(id))
    ) {
      return NextResponse.json(
        { error: "La lista de tableros no está sincronizada, recarga la página" },
        { status: 409 }
      );
    }

    await prisma.$transaction(
      orderedIds.map((id: string, index: number) =>
        prisma.board.update({ where: { id }, data: { order: index } })
      )
    );

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error) {
    console.error("Error al reordenar boards:", error);
    return NextResponse.json({ error: "Error al reordenar los tableros" }, { status: 500 });
  }
}
