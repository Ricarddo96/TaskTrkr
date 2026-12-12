/* eslint-disable @next/next/no-img-element -- la imagen viene de nuestra API (o de un blob local) y ya está redimensionada */
import { useId } from "react";

interface AvatarProps {
  src: string | null;
  size?: number;
  alt?: string;
  className?: string;
}

/**
 * Avatar circular. Si no hay imagen muestra un avatar genérico:
 * silueta suave sobre un degradado gris con un aro de luz (a juego con el tema glass de la app).
 */
export default function Avatar({ src, size = 40, alt = "", className = "" }: AvatarProps) {
  // useId puede contener caracteres no válidos en url(#...), los limpiamos
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const bgId = `avatar-bg-${uid}`;
  const fgId = `avatar-fg-${uid}`;
  return (
    <span
      className={`relative inline-flex shrink-0 overflow-hidden rounded-full ring-2 ring-white/40 shadow-md ${className}`}
      style={{ width: size, height: size }}
    >
      {src ? (
        <img src={src} alt={alt} width={size} height={size} className="h-full w-full object-cover" />
      ) : (
        <svg viewBox="0 0 64 64" className="h-full w-full" role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
          <defs>
            <linearGradient id={bgId} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9ca3af" />
              <stop offset="100%" stopColor="#374151" />
            </linearGradient>
            <linearGradient id={fgId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="100%" stopColor="#ffffff" stopOpacity="0.7" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#${bgId})`} />
          <circle cx="32" cy="25" r="11" fill={`url(#${fgId})`} />
          <path d="M11 60c1.8-11.5 10.6-18 21-18s19.2 6.5 21 18" fill={`url(#${fgId})`} />
        </svg>
      )}
    </span>
  );
}
