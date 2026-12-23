import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/authUser";
import { canSeeAvatar } from "@/lib/friendship";

/**
 * GET /api/users/:id/avatar → avatar de otro usuario (o del propio).
 * Solo si la relación lo permite (ver canSeeAvatar). Sin permiso, sin avatar y sin usuario
 * responden igual (404), para no revelar nada.
 *
 * El permiso se puede perder (dejar de ser amigos, un bloqueo), así que el navegador debe
 * revalidar siempre (no-cache): con el ETag, si no ha cambiado se responde 304 sin imagen.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response(null, { status: 401 });

  const { id } = await params;
  if (!(await canSeeAvatar(session.userId, id))) return new Response(null, { status: 404 });

  const meta = await prisma.user.findUnique({
    where: { id },
    select: { avatarUpdatedAt: true },
  });
  if (!meta?.avatarUpdatedAt) return new Response(null, { status: 404 });

  const headers = {
    ETag: `"${meta.avatarUpdatedAt.getTime()}"`,
    "Cache-Control": "private, no-cache",
  };
  if (request.headers.get("if-none-match") === headers.ETag) {
    return new Response(null, { status: 304, headers });
  }

  const user = await prisma.user.findUnique({
    where: { id },
    select: { avatar: true, avatarType: true },
  });
  if (!user?.avatar || !user.avatarType) return new Response(null, { status: 404 });

  return new Response(Buffer.from(user.avatar), {
    headers: {
      ...headers,
      "Content-Type": user.avatarType,
      "Content-Length": String(user.avatar.length),
      "X-Content-Type-Options": "nosniff",
    },
  });
}
