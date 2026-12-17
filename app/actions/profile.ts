"use server";
import { revalidatePath } from "next/cache";
import type { Prisma } from "@prisma/client";
import { ActionError, runAction, type ActionResult } from "@/lib/actionResult";
import { requireSession } from "@/lib/authUser";
import { prisma } from "@/lib/prisma";
import { PROFILE_LIMITS, PROFILE_OMIT, sniffImageType, toProfile, type UserProfile } from "@/lib/profile";

/**
 * Campos del FormData:
 *  - name:         string (opcional, vacío = sin nombre)
 *  - bio:          string (opcional, vacío = sin bio)
 *  - showInitials: "1" | "0" (opcional, solo iniciales en la barra lateral)
 *  - avatar:       File   (opcional, imagen ya redimensionada en el cliente)
 *  - removeAvatar: "1"    (opcional, vuelve al avatar genérico)
 * El email NO se puede modificar desde aquí.
 */
export async function updateProfile(form: FormData): Promise<ActionResult<UserProfile>> {
  return runAction("Error al guardar el perfil", async () => {
    const { userId } = await requireSession();
    const data: Prisma.UserUpdateInput = {};

    const name = form.get("name");
    if (typeof name === "string") {
      const trimmed = name.trim();
      if (trimmed.length > PROFILE_LIMITS.name) {
        throw new ActionError(`El nombre no puede superar ${PROFILE_LIMITS.name} caracteres`);
      }
      data.name = trimmed || null;
    }

    const bio = form.get("bio");
    if (typeof bio === "string") {
      const trimmed = bio.trim();
      if (trimmed.length > PROFILE_LIMITS.bio) {
        throw new ActionError(`La bio no puede superar ${PROFILE_LIMITS.bio} caracteres`);
      }
      data.bio = trimmed || null;
    }

    const showInitials = form.get("showInitials");
    if (showInitials !== null) {
      if (showInitials !== "1" && showInitials !== "0") throw new ActionError("Datos inválidos");
      data.showInitials = showInitials === "1";
    }

    const avatar = form.get("avatar");
    if (avatar instanceof File && avatar.size > 0) {
      if (avatar.size > PROFILE_LIMITS.avatarBytes) {
        throw new ActionError("La imagen es demasiado grande");
      }
      const bytes = new Uint8Array(await avatar.arrayBuffer());
      const type = sniffImageType(bytes);
      if (!type) {
        throw new ActionError("Formato de imagen no soportado (usa JPG, PNG o WebP)");
      }
      data.avatar = bytes;
      data.avatarType = type;
      data.avatarUpdatedAt = new Date();
    } else if (form.get("removeAvatar") === "1") {
      data.avatar = null;
      data.avatarType = null;
      data.avatarUpdatedAt = null;
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data,
      omit: PROFILE_OMIT,
    });
    revalidatePath("/boards");
    return toProfile(user);
  });
}
