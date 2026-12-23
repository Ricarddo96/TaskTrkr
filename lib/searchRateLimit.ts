import { consumeAttempt } from "./rateLimit";

const MAX_SEARCHES = 10;

/**
 * Comparte tabla con los demás límites. El prefijo evita choques: las claves de login son
 * hashes en hexadecimal.
 */
export const searchKey = (userId: string) => `search:${userId}`;

/**
 * Registra una búsqueda de usuarios y lanza un ActionError si ya se han agotado.
 * Cuentan todas, encuentren o no a alguien: lo que se limita es probar emails.
 */
export async function consumeSearchAttempt(userId: string) {
  await consumeAttempt(searchKey(userId), MAX_SEARCHES, "Demasiadas búsquedas.");
}
