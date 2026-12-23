import { createHash } from "node:crypto";
import { prisma } from "./prisma";
import { consumeAttempt } from "./rateLimit";

const MAX_ATTEMPTS = 5;

/** Se guarda un hash: tamaño fijo y sin almacenar los emails que alguien pruebe. */
const keyFor = (email: string) => createHash("sha256").update(email).digest("hex");

/**
 * Registra un intento de login y lanza un ActionError si la cuenta ya ha agotado los suyos.
 * Hay que llamarla ANTES de comprobar la contraseña (ver lib/rateLimit.ts).
 *
 * Cuenta por email y no por IP, para que cambiar de IP no dé más intentos. Vale igual para
 * emails sin cuenta, así el bloqueo no revela cuáles están registrados.
 */
export async function consumeLoginAttempt(email: string) {
  await consumeAttempt(keyFor(email), MAX_ATTEMPTS, "Demasiados intentos.");
}

/** Tras un login correcto, la cuenta recupera todos sus intentos. */
export async function clearLoginAttempts(email: string) {
  await prisma.loginAttempt.deleteMany({ where: { key: keyFor(email) } });
}
