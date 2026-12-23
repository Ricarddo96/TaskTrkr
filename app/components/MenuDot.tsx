/** Punto de aviso sobre un botón de menú (el botón debe estar posicionado). */
export default function MenuDot() {
  return (
    <span
      data-testid="menu-dot"
      className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-white/70"
      aria-hidden="true"
    />
  );
}
