"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { updateProfile } from "@/app/actions/profile";
import Avatar from "./Avatar";
import { getDisplayName, getInitials } from "./displayName";
import type { UserProfile } from "@/lib/profile";

const NAME_MAX = 50;
const BIO_MAX = 160;
const AVATAR_SIZE = 256;
const MAX_INPUT_FILE = 8 * 1024 * 1024; // 8 MB antes de redimensionar
const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/**
 * Recorta al centro (cuadrado) y redimensiona a 256x256 en el navegador.
 * Devuelve WebP (o JPEG si el navegador no sabe codificar WebP).
 */
async function resizeToSquare(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("No se pudo leer la imagen"));
      image.src = url;
    });

    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = (img.naturalWidth - side) / 2;
    const sy = (img.naturalHeight - side) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas no disponible");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);

    const toBlob = (type: string) =>
      new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));

    const webp = await toBlob("image/webp");
    if (webp && webp.type === "image/webp") return webp;
    const jpeg = await toBlob("image/jpeg");
    if (!jpeg) throw new Error("No se pudo procesar la imagen");
    return jpeg;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ProfileModal({
  profile,
  onClose,
  onSaved,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSaved: (profile: UserProfile) => void;
}) {
  const [name, setName] = useState(profile.name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [showInitials, setShowInitials] = useState(profile.showInitials);
  const [avatarBlob, setAvatarBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(profile.avatarUrl);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  // Foco inicial y bloqueo del scroll del body mientras el modal está abierto
  useEffect(() => {
    nameInputRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Escape para cerrar
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  // Liberar la URL temporal de la vista previa
  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite volver a elegir el mismo archivo
    if (!file) return;

    setError("");
    if (!ACCEPTED.includes(file.type)) {
      setError("Formato no soportado. Usa JPG, PNG, WebP o GIF.");
      return;
    }
    if (file.size > MAX_INPUT_FILE) {
      setError("La imagen no puede superar 8 MB.");
      return;
    }

    setProcessing(true);
    try {
      const blob = await resizeToSquare(file);
      setAvatarBlob(blob);
      setRemoveAvatar(false);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      console.error(err);
      setError("No se pudo procesar la imagen.");
    } finally {
      setProcessing(false);
    }
  };

  const handleRemoveAvatar = () => {
    setAvatarBlob(null);
    setRemoveAvatar(true);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    const form = new FormData();
    form.append("name", name);
    form.append("bio", bio);
    // Solo si cambia, como el avatar
    if (showInitials !== profile.showInitials) {
      form.append("showInitials", showInitials ? "1" : "0");
    }
    if (avatarBlob) {
      form.append("avatar", avatarBlob, avatarBlob.type === "image/webp" ? "avatar.webp" : "avatar.jpg");
    } else if (removeAvatar) {
      form.append("removeAvatar", "1");
    }

    try {
      const result = await updateProfile(form);
      if (!result.ok) {
        setError(result.error);
        setSaving(false);
        return;
      }
      onSaved(result.data);
    } catch (err) {
      console.error(err);
      setError("Error de conexión");
      setSaving(false);
    }
  };

  const hasAvatar = Boolean(previewUrl);
  const busy = saving || processing;

  return createPortal(
    <div className="profile-modal fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="profile-modal__backdrop absolute inset-0 bg-black/40 backdrop-blur-xs"
        onClick={() => !saving && onClose()}
      />

      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className="profile-modal__card relative w-full max-w-md max-h-[calc(100svh-2rem)] overflow-y-auto rounded-2xl bg-white/90 dark:bg-gray-900/90 backdrop-blur-lg shadow-2xl border border-white/60 dark:border-white/10 p-6"
      >
        <h2 id="profile-modal-title" className="text-xl font-semibold text-gray-800 dark:text-gray-100 mb-5">
          Editar perfil
        </h2>

        {/* Avatar */}
        <div className="flex items-center gap-4 mb-6">
          <div className="relative">
            <Avatar src={previewUrl} size={80} alt="Tu avatar" />
            {processing && (
              <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/30 backdrop-blur-[2px]">
                <span className="auth-spinner" style={{ width: 28, height: 28 }} />
              </span>
            )}
          </div>
          <div className="flex flex-col items-start gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept={ACCEPTED.join(",")}
              onChange={handleFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium text-white bg-gray-600 hover:bg-gray-500 shadow-sm active:scale-97 transition-all cursor-pointer disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                <path d="M17 8l-5-5-5 5M12 3v12" />
              </svg>
              {hasAvatar ? "Cambiar foto" : "Subir foto"}
            </button>
            {hasAvatar && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={busy}
                className="text-xs font-medium text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 transition-colors cursor-pointer disabled:opacity-50"
              >
                Quitar foto
              </button>
            )}
            <span className="text-xs text-gray-400">JPG, PNG, WebP o GIF · máx. 8 MB</span>
          </div>
        </div>

        {/* Campos */}
        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Nombre</span>
            <input
              ref={nameInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={NAME_MAX}
              placeholder="Tu nombre"
              autoComplete="name"
              className="px-4 py-2.5 text-base border border-gray-300 rounded-lg bg-white/80 text-gray-800 dark:border-white/15 dark:bg-white/5 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </label>

          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showInitials}
              onChange={(e) => setShowInitials(e.target.checked)}
              className="mt-0.5 size-4 shrink-0 accent-gray-600 dark:accent-blue-500 cursor-pointer"
            />
            <span className="flex flex-col gap-0.5 min-w-0">
              <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                Mostrar solo mis iniciales
              </span>
              <span className="text-xs text-gray-500 dark:text-gray-400 break-words">
                En la barra lateral aparecerá «{getInitials(getDisplayName(name, profile.email))}» en lugar de tu nombre.
              </span>
            </span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium text-gray-700 dark:text-gray-300">
              Bio
              <span className={`text-xs font-normal ${bio.length >= BIO_MAX ? "text-red-500 dark:text-red-400" : "text-gray-400"}`}>
                {bio.length}/{BIO_MAX}
              </span>
            </span>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={BIO_MAX}
              rows={3}
              placeholder="Cuéntanos algo sobre ti"
              className="px-4 py-2.5 text-base border border-gray-300 rounded-lg bg-white/80 text-gray-800 dark:border-white/15 dark:bg-white/5 dark:text-gray-100 placeholder-gray-400 resize-none focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">Email</span>
            <div className="relative">
              <input
                type="email"
                value={profile.email}
                readOnly
                aria-readonly="true"
                className="w-full pl-4 pr-10 py-2.5 text-base border border-gray-200 rounded-lg bg-gray-100/80 text-gray-500 dark:border-white/10 dark:bg-white/[0.03] dark:text-gray-400 cursor-not-allowed focus:outline-none"
              />
              <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 018 0v4" />
              </svg>
            </div>
            <span className="text-xs text-gray-400">El email con el que inicias sesión no se puede cambiar.</span>
          </label>
        </div>

        {error && <p className="mt-4 text-sm text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 mt-6">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-lg text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-800/10 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg text-sm font-medium text-white bg-gray-600 hover:bg-gray-500 shadow-sm hover:shadow-md active:scale-97 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}
