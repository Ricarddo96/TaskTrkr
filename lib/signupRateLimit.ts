import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { consumeAttempt } from "./rateLimit";

const MAX_SIGNUPS = 5;

export const signupKey = (ip: string) => `signup:${createHash("sha256").update(ip).digest("hex")}`;

/**
 * IP del cliente según las cabeceras. En Vercel las escribe la plataforma y el cliente no
 * puede falsearlas; en un servidor sin un proxy que las sobrescriba, sí podría.
 */
async function clientIp() {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0].trim() || "unknown";
}

/**
 * El registro dice si un email ya tiene cuenta, así que sin límite serviría para averiguarlo.
 * Cuenta por IP porque quien pruebe emails usa uno distinto cada vez.
 */
export async function consumeSignupAttempt() {
  await consumeAttempt(signupKey(await clientIp()), MAX_SIGNUPS, "Demasiados intentos de registro.");
}
