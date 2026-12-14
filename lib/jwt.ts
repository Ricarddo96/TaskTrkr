import jwt from "jsonwebtoken";

/** Duración de la sesión en segundos (7 días). La comparten el token y su cookie. */
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

interface TokenPayload {
  userId: string;
  email: string;
  iat?: number; // Issued at (añadido automáticamente por JWT)
  exp?: number; // Expiration (añadido automáticamente por JWT)
}

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_SECRET no está definido en las variables de entorno");
  }
  return secret;
}

export function generateToken(userId: string, email: string): string {
  return jwt.sign({ userId, email }, getSecret(), { expiresIn: SESSION_MAX_AGE });
}

/** Devuelve los datos del token, o null si no es válido o ha caducado. */
export function verifyToken(token: string): TokenPayload | null {
  const secret = getSecret(); // fuera del try: si falta, debe fallar y no parecer un token inválido
  try {
    return jwt.verify(token, secret) as TokenPayload;
  } catch (error) {
    console.error("error al decodificar el token", error);
    return null;
  }
}
