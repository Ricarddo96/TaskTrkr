/**
 * Resultado de una Server Action.
 * Los errores esperados se DEVUELVEN en vez de lanzarse: en producción Next.js oculta
 * el mensaje de los errores lanzados y el cliente solo vería un texto genérico.
 */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Error esperado cuyo mensaje se puede mostrar al usuario. */
export class ActionError extends Error {}

/**
 * Ejecuta el cuerpo de una Server Action y lo convierte en ActionResult.
 * Los errores inesperados se registran en el servidor y el cliente recibe `fallback`.
 */
export async function runAction<T>(
  fallback: string,
  fn: () => Promise<T>
): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (error instanceof ActionError) {
      return { ok: false, error: error.message };
    }
    console.error(`${fallback}:`, error);
    return { ok: false, error: fallback };
  }
}

/**
 * Valida un texto obligatorio y lo devuelve sin espacios alrededor.
 * Recibe `unknown` porque los tipos de una Server Action no se comprueban en runtime.
 */
export function requireText(value: unknown, message: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new ActionError(message);
  }
  return value.trim();
}
