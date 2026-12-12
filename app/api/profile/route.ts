import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser } from "@/lib/authUser";
import { getUserProfile, PROFILE_LIMITS, sniffImageType, toProfile } from "@/lib/profile";

async function requireUser() {
  try {
    return await getAuthenticatedUser();
  } catch {
    return null;
  }
}

/** GET /api/profile → perfil del usuario autenticado */
export async function GET() {
  const authUser = await requireUser();
  if (!authUser) {
    return NextResponse.json({ message: "No autenticado" }, { status: 401 });
  }

  const profile = await getUserProfile(authUser.userId);
  if (!profile) {
    return NextResponse.json({ message: "Usuario no encontrado" }, { status: 404 });
  }
  return NextResponse.json(profile);
}

/**
 * PATCH /api/profile (multipart/form-data)
 *  - name:         string (opcional, vacío = sin nombre)
 *  - bio:          string (opcional, vacío = sin bio)
 *  - avatar:       File   (opcional, imagen ya redimensionada en el cliente)
 *  - removeAvatar: "1"    (opcional, vuelve al avatar genérico)
 * El email NO se puede modificar desde aquí.
 */
export async function PATCH(request: Request) {
  const authUser = await requireUser();
  if (!authUser) {
    return NextResponse.json({ message: "No autenticado" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ message: "Datos inválidos" }, { status: 400 });
  }

  const data: {
    name?: string | null;
    bio?: string | null;
    avatar?: Uint8Array<ArrayBuffer> | null;
    avatarType?: string | null;
    avatarUpdatedAt?: Date | null;
  } = {};

  const name = form.get("name");
  if (typeof name === "string") {
    const trimmed = name.trim();
    if (trimmed.length > PROFILE_LIMITS.name) {
      return NextResponse.json(
        { message: `El nombre no puede superar ${PROFILE_LIMITS.name} caracteres` },
        { status: 400 }
      );
    }
    data.name = trimmed || null;
  }

  const bio = form.get("bio");
  if (typeof bio === "string") {
    const trimmed = bio.trim();
    if (trimmed.length > PROFILE_LIMITS.bio) {
      return NextResponse.json(
        { message: `La bio no puede superar ${PROFILE_LIMITS.bio} caracteres` },
        { status: 400 }
      );
    }
    data.bio = trimmed || null;
  }

  const avatar = form.get("avatar");
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > PROFILE_LIMITS.avatarBytes) {
      return NextResponse.json({ message: "La imagen es demasiado grande" }, { status: 413 });
    }
    const bytes = new Uint8Array(await avatar.arrayBuffer());
    const type = sniffImageType(bytes);
    if (!type) {
      return NextResponse.json(
        { message: "Formato de imagen no soportado (usa JPG, PNG o WebP)" },
        { status: 415 }
      );
    }
    data.avatar = bytes;
    data.avatarType = type;
    data.avatarUpdatedAt = new Date();
  } else if (form.get("removeAvatar") === "1") {
    data.avatar = null;
    data.avatarType = null;
    data.avatarUpdatedAt = null;
  }

  try {
    const user = await prisma.user.update({
      where: { id: authUser.userId },
      data,
      select: { name: true, email: true, bio: true, avatarUpdatedAt: true },
    });
    return NextResponse.json(toProfile(user));
  } catch (error) {
    console.error("Error al actualizar el perfil:", error);
    return NextResponse.json({ message: "Error en el servidor" }, { status: 500 });
  }
}
