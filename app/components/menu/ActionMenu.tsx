"use client";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";

export interface ActionMenuItem {
  key: string;
  label: string;
  /** Texto mientras la acción asíncrona está en curso (p. ej. "Archivando...") */
  busyLabel?: string;
  icon: ReactNode;
  variant?: "default" | "danger";
  /** Dibuja un separador encima del elemento */
  separatorBefore?: boolean;
  /**
   * - Si devuelve una Promise, el menú sigue abierto mostrando `busyLabel` y se cierra al terminar.
   * - Con `closeFirst`, el menú se cierra antes de ejecutar la acción (útil para abrir modales o confirm()).
   */
  onSelect: () => void | Promise<void>;
  closeFirst?: boolean;
  disabled?: boolean;
}

const MENU_WIDTH = 184;
const CLOSE_ANIMATION_MS = 160;

// Los eventos de React atraviesan los portales: evitamos que lleguen a handles de drag o a <Link>
const stop = (e: SyntheticEvent) => e.stopPropagation();

const TRIGGER_ICONS = {
  dots: (
    <path d="M10 6a2 2 0 110-4 2 2 0 010 4zM10 12a2 2 0 110-4 2 2 0 010 4zM10 18a2 2 0 110-4 2 2 0 010 4z" />
  ),
  lines: (
    <path d="M3 5a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 10a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zM3 15a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" />
  ),
};

/**
 * Menú de acciones compartido por tableros, listas y tarjetas:
 * dropdown glass que se despliega hacia la derecha con animación, iconos de línea y
 * colores consistentes (gris / rojo para acciones destructivas).
 */
export default function ActionMenu({
  items,
  title,
  ariaLabel,
  triggerIcon = "dots",
  tone = "dark",
  busy = false,
}: {
  items: ActionMenuItem[];
  /** Cabecera pequeña del menú (nombre del elemento) */
  title?: string;
  ariaLabel: string;
  triggerIcon?: keyof typeof TRIGGER_ICONS;
  /** "dark" sobre superficies claras (listas, tarjetas); "light" sobre imágenes (tableros) */
  tone?: "dark" | "light";
  /** Muestra un spinner en el botón (p. ej. mientras se borra) */
  busy?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const [runningKey, setRunningKey] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const visible = isOpen && !isClosing;

  const closeMenu = useCallback(() => {
    setIsClosing(true);
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
    }, CLOSE_ANIMATION_MS);
  }, []);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    []
  );

  // Cerrar con click fuera, Escape, scroll o resize (el menú es `fixed`)
  useEffect(() => {
    if (!visible) return;

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      closeMenu();
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeMenu();
        buttonRef.current?.focus();
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKey);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("resize", closeMenu);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
    };
  }, [visible, closeMenu]);

  const handleToggle = (e: React.MouseEvent) => {
    // Dentro de un <Link> (tableros): no navegar
    e.preventDefault();
    e.stopPropagation();
    if (visible) {
      closeMenu();
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Se despliega hacia la derecha del botón; si no cabe, se pega al borde derecho
    const left = Math.min(rect.left, window.innerWidth - MENU_WIDTH - 12);
    setPosition({ top: rect.bottom + 6, left: Math.max(12, left) });
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setIsClosing(false);
    setIsOpen(true);
  };

  const handleSelect = async (e: React.MouseEvent, item: ActionMenuItem) => {
    e.preventDefault();
    e.stopPropagation();
    if (item.closeFirst) {
      closeMenu();
      await item.onSelect();
      return;
    }
    const result = item.onSelect();
    if (result instanceof Promise) {
      setRunningKey(item.key);
      try {
        await result;
      } finally {
        setRunningKey(null);
      }
    }
    closeMenu();
  };

  // Flechas arriba/abajo para moverse entre opciones
  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []
    );
    if (!buttons.length) return;
    const idx = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "ArrowDown" ? (idx + 1) % buttons.length : (idx - 1 + buttons.length) % buttons.length;
    buttons[next].focus();
  };

  const triggerClass =
    tone === "light"
      ? visible
        ? "bg-white/25 text-white"
        : "text-white/80 hover:text-white hover:bg-white/20"
      : visible
        ? "bg-gray-800/10 text-gray-900 dark:bg-white/15 dark:text-white"
        : "text-gray-600 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-300 dark:hover:text-white dark:hover:bg-white/10";

  const itemBase =
    "action-menu__item group w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors duration-150 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none";

  const menu =
    isOpen &&
    position &&
    typeof document !== "undefined" &&
    createPortal(
      <div
        ref={menuRef}
        role="menu"
        aria-label={title ? `Opciones de ${title}` : ariaLabel}
        data-closing={isClosing}
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
        onClick={stop}
        onKeyDown={handleMenuKeyDown}
        className="action-menu fixed z-9999 p-1.5 rounded-xl bg-white/85 dark:bg-gray-900/90 backdrop-blur-lg border border-white/60 dark:border-white/10 shadow-xl shadow-black/15"
        style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
      >
        {title && (
          <div className="px-3 pt-1.5 pb-2 mb-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400 truncate border-b border-gray-200/70 dark:border-white/10">
            {title}
          </div>
        )}

        {items.map((item, index) => {
          const danger = item.variant === "danger";
          return (
            <div key={item.key}>
              {item.separatorBefore && <div className="my-1 h-px bg-gray-200/70 dark:bg-white/10" role="separator" />}
              <button
                role="menuitem"
                onClick={(e) => handleSelect(e, item)}
                disabled={item.disabled || runningKey !== null}
                style={{ animationDelay: `${40 * (index + 1)}ms` }}
                className={`${itemBase} ${
                  danger
                    ? "text-red-600 hover:bg-red-500/10 hover:text-red-700 focus-visible:bg-red-500/10 dark:text-red-400 dark:hover:text-red-300"
                    : "text-gray-700 hover:bg-gray-800/[0.06] hover:text-gray-900 focus-visible:bg-gray-800/[0.06] dark:text-gray-200 dark:hover:bg-white/10 dark:hover:text-white dark:focus-visible:bg-white/10"
                }`}
              >
                <span
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    danger ? "text-red-500 group-hover:text-red-600 dark:text-red-400 dark:group-hover:text-red-300" : "text-gray-500 group-hover:text-gray-800 dark:text-gray-400 dark:group-hover:text-white"
                  }`}
                >
                  {item.icon}
                </span>
                {runningKey === item.key && item.busyLabel ? item.busyLabel : item.label}
              </button>
            </div>
          );
        })}
      </div>,
      document.body
    );

  return (
    <>
      <button
        ref={buttonRef}
        onClick={handleToggle}
        onPointerDown={stop}
        onMouseDown={stop}
        onTouchStart={stop}
        onKeyDown={stop}
        disabled={busy}
        className={`p-1 rounded-full transition-colors cursor-pointer disabled:opacity-60 ${triggerClass}`}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={visible}
      >
        {busy ? (
          <svg className="w-5 h-5 animate-spin" fill="none" viewBox="0 0 24 24" aria-hidden="true">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        ) : (
          <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
            {TRIGGER_ICONS[triggerIcon]}
          </svg>
        )}
      </button>
      {menu}
    </>
  );
}

/* ───────────── Iconos compartidos (trazo de línea, heredan el color) ───────────── */
const iconProps = {
  className: "w-4 h-4",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export const EditIcon = () => (
  <svg {...iconProps}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
  </svg>
);

export const ArchiveIcon = () => (
  <svg {...iconProps}>
    <rect x="3" y="4" width="18" height="4" rx="1" />
    <path d="M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8" />
    <path d="M10 12h4" />
  </svg>
);

export const TagIcon = () => (
  <svg {...iconProps}>
    <path d="M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L3 13V3h10l7.6 7.6a2 2 0 010 2.8z" />
    <circle cx="7.5" cy="7.5" r="1.5" />
  </svg>
);

export const TrashIcon = () => (
  <svg {...iconProps}>
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
    <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
);
