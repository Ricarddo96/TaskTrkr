import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ActionError } from "./actionResult";
import { generateToken, SESSION_MAX_AGE, verifyToken } from "./jwt";
import { prisma } from "./prisma";

const SESSION_COOKIE = "token";

/** Sesión actual, o null si no hay token o no es válido. */
export async function getSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? verifyToken(token) : null;
}

/** Para Server Actions: lanza un ActionError si no hay sesión. */
export async function requireSession() {
  const session = await getSession();
  if (!session) throw new ActionError("Tu sesión ha caducado, vuelve a iniciar sesión");
  return session;
}

/** Para páginas privadas: redirige a /login si no hay sesión. */
export async function requirePageSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/**
 * Para /login y /signup: redirige a /boards si ya hay sesión.
 * Comprueba que el usuario exista, porque /boards devuelve a /login si fue borrado
 * y se produciría un bucle de redirecciones.
 */
export async function redirectIfAuthenticated() {
  const session = await getSession();
  if (!session) return;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true },
  });
  if (user) redirect("/boards");
}

/** Solo se puede llamar desde una Server Action (escribe cookies). */
export async function createSession(user: { id: string; email: string }) {
  (await cookies()).set(SESSION_COOKIE, generateToken(user.id, user.email), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: SESSION_MAX_AGE,
  });
}

/** Solo se puede llamar desde una Server Action (escribe cookies). */
export async function deleteSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
