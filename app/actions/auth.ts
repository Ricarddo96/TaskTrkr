"use server";
import bcrypt from "bcrypt";
import { ActionError, requireText, runAction, type ActionResult } from "@/lib/actionResult";
import { createSession, deleteSession } from "@/lib/authUser";
import { clearLoginAttempts, consumeLoginAttempt } from "@/lib/loginRateLimit";
import { prisma } from "@/lib/prisma";
import { consumeSignupAttempt } from "@/lib/signupRateLimit";

const PASSWORD_MIN_LENGTH = 6;

/** Validación común de login y signup. La contraseña no se recorta: los espacios cuentan. */
function parseCredentials(email: unknown, password: unknown) {
  const cleanEmail = requireText(email, "El email es requerido");
  if (typeof password !== "string" || password === "") {
    throw new ActionError("La contraseña es requerida");
  }
  return { email: cleanEmail, password };
}

export async function login(email: string, password: string): Promise<ActionResult> {
  return runAction("Error al iniciar sesión", async () => {
    const credentials = parseCredentials(email, password);
    await consumeLoginAttempt(credentials.email);

    const user = await prisma.user.findUnique({ where: { email: credentials.email } });
    if (!user || !(await bcrypt.compare(credentials.password, user.password))) {
      throw new ActionError("Email o contraseña incorrectos");
    }
    await clearLoginAttempts(credentials.email);
    await createSession(user);
  });
}

export async function signup(email: string, password: string): Promise<ActionResult> {
  return runAction("Error al registrar usuario", async () => {
    const credentials = parseCredentials(email, password);
    if (credentials.password.length < PASSWORD_MIN_LENGTH) {
      throw new ActionError(
        `La contraseña debe tener al menos ${PASSWORD_MIN_LENGTH} caracteres`
      );
    }
    // Después de validar (un formulario mal rellenado no cuenta) y antes de mirar el email
    await consumeSignupAttempt();
    const existing = await prisma.user.findUnique({
      where: { email: credentials.email },
      select: { id: true },
    });
    if (existing) throw new ActionError("El email ya está registrado.");

    const user = await prisma.user.create({
      data: {
        email: credentials.email,
        password: await bcrypt.hash(credentials.password, 10),
      },
    });
    await createSession(user);
  });
}

/* La cookie es httpOnly, así que el cliente no puede eliminarla: tiene que hacerlo el servidor. */
export async function logout(): Promise<ActionResult> {
  return runAction("Error al cerrar sesión", deleteSession);
}
