import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/authUser";

/**
 * GET /api/profile/avatar → imagen del avatar del usuario autenticado.
 * La URL lleva ?v=<timestamp>, así que se puede cachear de forma agresiva (privada).
 */
export async function GET() {
  let userId: string;
  try {
    userId = (await getAuthenticatedUser()).userId;
  } catch {
    return new Response(null, { status: 401 });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatar: true, avatarType: true },
  });

  if (!user?.avatar || !user.avatarType) {
    return new Response(null, { status: 404 });
  }

  return new Response(Buffer.from(user.avatar), {
    headers: {
      "Content-Type": user.avatarType,
      "Content-Length": String(user.avatar.length),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
