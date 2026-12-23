"use client";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useArchivedBlur } from "./boards/useArchivedBlur";

/*
 * Marco de los paneles laterales (archivados y amigos): drawer a la derecha con pestañas,
 * cierre con Escape o pulsando fuera y desenfoque opcional.
 */

const noopSubscribe = () => () => {};

export default function SidePanel({
  open,
  onClose,
  title,
  label,
  toolbar,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Nombre del diálogo para lectores de pantalla */
  label: string;
  /** Zona fija bajo el título (buscador, pestañas) */
  toolbar?: ReactNode;
  children: ReactNode;
}) {
  const [blur, setBlur] = useArchivedBlur();
  // true solo en el cliente (el portal necesita document.body)
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!mounted) return null;
  return createPortal(
    <div
      className="side-panel fixed inset-0 z-40"
      data-open={open}
      aria-hidden={!open}
      // `inert` impide el foco en el panel cerrado
      {...(!open ? { inert: true } : {})}
    >
      <div className="side-panel__backdrop absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />

      <aside
        role="dialog"
        aria-modal="true"
        aria-label={label}
        data-glass={blur}
        className="side-panel__drawer absolute top-0 right-0 h-full w-full sm:w-[400px] flex flex-col bg-white/85 dark:bg-gray-900/90 backdrop-blur-xl shadow-2xl border-l border-white/60 dark:border-white/10 glass:bg-transparent dark:glass:bg-gray-950/50 glass:backdrop-blur-2xl glass:shadow-lg glass:border-l-0"
      >
        <header className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100 glass:-ml-3 glass:px-3 glass:py-0.5 glass:rounded-full glass:bg-black/50 glass:text-white">{title}</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-gray-500 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 glass:bg-black/50 glass:text-white glass:hover:bg-black/70 glass:hover:text-white transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        {toolbar}

        <div className="flex-1 overflow-y-auto px-5 py-4" role="tabpanel">
          {children}
        </div>

        <footer className="flex justify-end px-5 pt-2 pb-4">
          <button
            type="button"
            onClick={() => setBlur(!blur)}
            aria-pressed={blur}
            className="min-h-11 inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium text-gray-700 bg-gray-800/[0.06] hover:bg-gray-800/10 border border-gray-800/10 dark:text-gray-200 dark:bg-white/10 dark:hover:bg-white/20 dark:border-white/15 glass:text-white glass:bg-black/50 glass:hover:bg-black/70 glass:border-white/50 active:scale-97 transition-all cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 2.7l5.66 5.66a8 8 0 11-11.31 0z" />
              <path className="hidden glass:block" d="M12 2.7V22a8 8 0 005.66-13.64z" fill="currentColor" />
            </svg>
            Desenfoque
          </button>
        </footer>
      </aside>
    </div>,
    document.body
  );
}

/** Pestañas con indicador deslizante. */
export function SegmentedTabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const index = tabs.findIndex((t) => t.id === value);
  return (
    <div role="tablist" aria-label={label}>
      <div
        className="relative grid p-1 rounded-lg bg-gray-800/[0.06] dark:bg-white/5 glass:bg-black/50"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        <span
          className="absolute top-1 bottom-1 left-1 rounded-md bg-white shadow-sm dark:bg-gray-700 glass:bg-white/15 transition-transform duration-300 ease-out"
          style={{ width: `calc((100% - 8px) / ${tabs.length})`, transform: `translateX(${index * 100}%)` }}
          aria-hidden="true"
        />
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={value === tab.id}
            onClick={() => onChange(tab.id)}
            className={`relative z-10 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              value === tab.id ? "text-gray-900 dark:text-white glass:text-white" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 glass:text-white/90 glass:hover:text-white"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({ text, icon }: { text: string; icon: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-gray-400 glass:rounded-lg glass:bg-black/50 glass:text-white/90">
      {icon}
      <p className="text-sm">{text}</p>
    </div>
  );
}
