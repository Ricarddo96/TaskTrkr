import { createHash } from "node:crypto";
import { ActionError } from "./actionResult";
import { prisma } from "./prisma";

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000;

/** Se guarda un hash: tamaño fijo y sin almacenar los emails que alguien pruebe. */
const keyFor = (email: string) => createHash("sha256").update(email).digest("hex");

/**
 * Registra un intento de login y lanza un ActionError si la cuenta ya ha agotado los suyos.
 *
 * Hay que llamarla ANTES de comprobar la contraseña: si solo se contaran los fallos después,
 * muchas peticiones en paralelo pasarían todas antes de que subiera el contador.
 *
 * Cuenta por email y no por IP, para que cambiar de IP no dé más intentos. Vale igual para
 * emails sin cuenta, así el bloqueo no revela cuáles están registrados.
 */
export async function consumeLoginAttempt(email: string) {
  const key = keyFor(email);
  const now = Date.now();

  // Limpia todas las ventanas caducadas, incluida la de este email
  await prisma.loginAttempt.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });

  // La ventana empieza en el primer intento; los siguientes no la alargan
  const { count, expiresAt } = await prisma.loginAttempt.upsert({
    where: { key },
    create: { key, count: 1, expiresAt: new Date(now + WINDOW_MS) },
    update: { count: { increment: 1 } },
  });

  if (count > MAX_ATTEMPTS) {
    const minutes = Math.max(1, Math.ceil((expiresAt.getTime() - now) / 60_000));
    throw new ActionError(
      `Demasiados intentos. Vuelve a intentarlo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`
    );
  }
}

/** Tras un login correcto, la cuenta recupera todos sus intentos. */
export async function clearLoginAttempts(email: string) {
  await prisma.loginAttempt.deleteMany({ where: { key: keyFor(email) } });
}
