import { prisma } from "@/lib/prisma";

export const PROFILE_LIMITS = {
  name: 50,
  bio: 160,
  /** Tamaño máximo del avatar ya procesado que acepta el servidor */
  avatarBytes: 512 * 1024,
} as const;

/**
 * Lo que no se lee al cargar el perfil. El resto tampoco llega entero al cliente:
 * `toProfile` copia solo los campos de UserProfile.
 */
export const PROFILE_OMIT = { password: true, avatar: true } as const;

/** Datos del perfil que se pueden enviar al cliente (nunca la contraseña ni los bytes del avatar) */
export interface UserProfile {
  name: string | null;
  email: string;
  bio: string | null;
  /** La barra lateral muestra las iniciales en lugar del nombre */
  showInitials: boolean;
  /** URL versionada del avatar, o null si el usuario no ha subido ninguno */
  avatarUrl: string | null;
}

export async function getUserProfile(userId: string): Promise<UserProfile | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    omit: PROFILE_OMIT,
  });
  if (!user) return null;
  return toProfile(user);
}

export function toProfile(user: {
  name: string | null;
  email: string;
  bio: string | null;
  showInitials: boolean;
  avatarUpdatedAt: Date | null;
}): UserProfile {
  return {
    name: user.name,
    email: user.email,
    bio: user.bio,
    showInitials: Boolean(user.showInitials),
    // ?v= rompe la caché del navegador cada vez que cambia el avatar
    avatarUrl: user.avatarUpdatedAt
      ? `/api/profile/avatar?v=${user.avatarUpdatedAt.getTime()}`
      : null,
  };
}

/**
 * Detecta el tipo real de imagen por sus "magic bytes" (no nos fiamos del MIME del cliente).
 */
export function sniffImageType(bytes: Uint8Array): "image/webp" | "image/jpeg" | "image/png" | null {
  if (bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && // RIFF
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) { // WEBP
    return "image/webp";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 8 &&
      bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return "image/png";
  }
  return null;
}
