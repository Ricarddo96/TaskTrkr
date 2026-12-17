// Partículas que no cuentan como inicial: «Ana de la Torre» → AT
const PARTICLES = new Set(["de", "del", "la", "las", "los", "y"]);

/** Nombre del perfil o, si no tiene, la parte local del email. */
export function getDisplayName(name: string | null, email: string) {
  return name?.trim() || email.split("@")[0];
}

/** «Juan García López» → JGL, «ricardo.lopez96» → RL */
export function getInitials(text: string) {
  const words = text.normalize("NFC").split(/[\s._+-]+/u).filter(Boolean);
  const significant = words.filter((word) => !PARTICLES.has(word));
  const initials = (significant.length > 0 ? significant : words)
    // Primera letra con sus marcas: salta comillas, números y emojis
    .map((word) => word.match(/\p{L}\p{M}*/u)?.[0] ?? "")
    .join("")
    // No toLocaleUpperCase: servidor y navegador podrían dar resultados distintos
    .toUpperCase();

  // Sin ninguna letra («123», un emoji): el primer carácter
  return initials || (Array.from(text.trim())[0] ?? "");
}
