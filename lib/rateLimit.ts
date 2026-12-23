import { ActionError } from "./actionResult";
import { prisma } from "./prisma";

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Registra un intento en `key` y lanza un ActionError con `message` si ya había `max` en los
 * últimos 15 minutos.
 *
 * Hay que llamarla ANTES de la operación que protege: si solo se contara después, muchas
 * peticiones en paralelo pasarían todas antes de que subiera el contador.
 */
export async function consumeAttempt(key: string, max: number, message: string) {
  const now = Date.now();

  // Limpia todas las ventanas caducadas, incluida la de esta clave
  await prisma.loginAttempt.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });

  // La ventana empieza en el primer intento; los siguientes no la alargan
  const { count, expiresAt } = await prisma.loginAttempt.upsert({
    where: { key },
    create: { key, count: 1, expiresAt: new Date(now + WINDOW_MS) },
    update: { count: { increment: 1 } },
  });

  if (count > max) {
    const minutes = Math.max(1, Math.ceil((expiresAt.getTime() - now) / 60_000));
    throw new ActionError(
      `${message} Vuelve a intentarlo en ${minutes} ${minutes === 1 ? "minuto" : "minutos"}.`
    );
  }
}
