"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { restoreCard, deleteArchivedCard } from "@/app/actions/cards";
import { restoreList, deleteArchivedList } from "@/app/actions/lists";
import type { ActionResult } from "@/lib/actionResult";
import { useArchivedBlur } from "./useArchivedBlur";

export interface ArchivedCardItem {
  id: string;
  title: string;
  archivedAt: Date | null;
  list: { title: string; archived: boolean };
}

export interface ArchivedListItem {
  id: string;
  title: string;
  archivedAt: Date | null;
  _count: { cards: number };
}

type Tab = "cards" | "lists";

const noopSubscribe = () => () => {};

const dateFormatter = new Intl.DateTimeFormat("es-ES", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export default function ArchivedPanel({
  cards,
  lists,
}: {
  cards: ArchivedCardItem[];
  lists: ArchivedListItem[];
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("cards");
  const [blur, setBlur] = useArchivedBlur();
  // true solo en el cliente (el portal necesita document.body)
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );
  const total = cards.length + lists.length;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-sm shadow-sm active:scale-97 transition-all cursor-pointer"
      >
        <ArchiveIcon className="w-4 h-4" />
        Archivados
        {total > 0 && (
          <span className="min-w-5 h-5 px-1.5 inline-flex items-center justify-center rounded-full bg-white/90 text-gray-800 dark:bg-gray-200 text-xs font-semibold">
            {total}
          </span>
        )}
      </button>

      {mounted &&
        createPortal(
          <div
            className="archived-panel fixed inset-0 z-40"
            data-open={open}
            aria-hidden={!open}
            // `inert` impide el foco en el panel cerrado
            {...(!open ? { inert: true } : {})}
          >
            <div className="archived-panel__backdrop absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={() => setOpen(false)} />

            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Elementos archivados"
              data-glass={blur}
              className="archived-panel__drawer absolute top-0 right-0 h-full w-full sm:w-[400px] flex flex-col bg-white/85 dark:bg-gray-900/90 backdrop-blur-xl shadow-2xl border-l border-white/60 dark:border-white/10 glass:bg-transparent dark:glass:bg-gray-950/50 glass:backdrop-blur-2xl glass:shadow-lg glass:border-l-0"
            >
              <header className="flex items-center justify-between px-5 pt-5 pb-3">
                <h2 className="text-lg font-semibold text-gray-800 dark:text-gray-100 glass:-ml-3 glass:px-3 glass:py-0.5 glass:rounded-full glass:bg-black/50 glass:text-white">Archivados</h2>
                <button
                  onClick={() => setOpen(false)}
                  className="p-1.5 rounded-full text-gray-500 hover:text-gray-800 hover:bg-gray-800/10 dark:text-gray-400 dark:hover:text-white dark:hover:bg-white/10 glass:bg-black/50 glass:text-white glass:hover:bg-black/70 glass:hover:text-white transition-colors cursor-pointer"
                  aria-label="Cerrar"
                >
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              </header>

              {/* Pestañas */}
              <div className="px-5" role="tablist">
                <div className="relative grid grid-cols-2 p-1 rounded-lg bg-gray-800/[0.06] dark:bg-white/5 glass:bg-black/50">
                  <span
                    className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-md bg-white shadow-sm dark:bg-gray-700 glass:bg-white/15 transition-transform duration-300 ease-out"
                    style={{ transform: tab === "lists" ? "translateX(100%)" : "translateX(0)" }}
                    aria-hidden="true"
                  />
                  {(["cards", "lists"] as const).map((t) => (
                    <button
                      key={t}
                      role="tab"
                      aria-selected={tab === t}
                      onClick={() => setTab(t)}
                      className={`relative z-10 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
                        tab === t ? "text-gray-900 dark:text-white glass:text-white" : "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 glass:text-white/90 glass:hover:text-white"
                      }`}
                    >
                      {t === "cards" ? `Tarjetas (${cards.length})` : `Listas (${lists.length})`}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-5 py-4" role="tabpanel">
                {tab === "cards" ? (
                  cards.length === 0 ? (
                    <EmptyState text="No hay tarjetas archivadas" />
                  ) : (
                    <ul className="space-y-2">
                      {cards.map((card) => (
                        <ArchivedRow
                          key={card.id}
                          title={card.title}
                          meta={`En ${card.list.title}${card.list.archived ? " (lista archivada)" : ""}`}
                          archivedAt={card.archivedAt}
                          onRestore={() => restoreCard(card.id)}
                          onDelete={() => deleteArchivedCard(card.id)}
                          restoreHint={card.list.archived ? "También restaurará su lista" : undefined}
                        />
                      ))}
                    </ul>
                  )
                ) : lists.length === 0 ? (
                  <EmptyState text="No hay listas archivadas" />
                ) : (
                  <ul className="space-y-2">
                    {lists.map((list) => (
                      <ArchivedRow
                        key={list.id}
                        title={list.title}
                        meta={`${list._count.cards} ${list._count.cards === 1 ? "tarjeta" : "tarjetas"}`}
                        archivedAt={list.archivedAt}
                        onRestore={() => restoreList(list.id)}
                        onDelete={() => deleteArchivedList(list.id)}
                      />
                    ))}
                  </ul>
                )}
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
        )}
    </>
  );
}

function ArchivedRow({
  title,
  meta,
  archivedAt,
  onRestore,
  onDelete,
  restoreHint,
}: {
  title: string;
  meta: string;
  archivedAt: Date | null;
  onRestore: () => Promise<ActionResult>;
  onDelete: () => Promise<ActionResult>;
  restoreHint?: string;
}) {
  const [busy, setBusy] = useState<null | "restore" | "delete">(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState("");

  const run = async (kind: "restore" | "delete", action: () => Promise<ActionResult>) => {
    setBusy(kind);
    setError("");
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        setBusy(null);
      }
    } catch (err) {
      console.error(err);
      setError(kind === "restore" ? "Error al restaurar" : "Error al eliminar");
      setBusy(null);
    }
  };

  return (
    <li className="rounded-lg bg-white/70 border border-gray-200/70 dark:bg-white/5 dark:border-white/10 glass:bg-black/50 glass:border-white/15 px-3 py-2.5 shadow-sm">
      <div className="min-w-0">
        <div className="font-medium text-gray-800 dark:text-gray-100 glass:text-white truncate">{title}</div>
        <div className="text-xs text-gray-500 dark:text-gray-400 glass:text-white/90 mt-0.5 truncate">
          {meta}
          {archivedAt && ` · ${dateFormatter.format(new Date(archivedAt))}`}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 mt-2">
        {confirmDelete ? (
          <>
            <span className="mr-auto text-xs text-red-600 font-medium dark:text-red-400 glass:text-red-200">¿Eliminar para siempre?</span>
            <button
              onClick={() => setConfirmDelete(false)}
              disabled={busy !== null}
              className="px-2.5 py-1 rounded-md text-xs font-medium text-gray-600 hover:bg-gray-800/10 dark:text-gray-300 dark:hover:bg-white/10 glass:text-white glass:hover:bg-white/10 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              onClick={() => run("delete", onDelete)}
              disabled={busy !== null}
              className="px-2.5 py-1 rounded-md text-xs font-medium text-white bg-red-600 hover:bg-red-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {busy === "delete" ? "Eliminando..." : "Eliminar"}
            </button>
          </>
        ) : (
          <>
            <button
              onClick={() => run("restore", onRestore)}
              disabled={busy !== null}
              title={restoreHint}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-white bg-gray-600 hover:bg-gray-500 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
              </svg>
              {busy === "restore" ? "Restaurando..." : "Restaurar"}
            </button>
            <button
              onClick={() => setConfirmDelete(true)}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium text-red-600 hover:bg-red-500/10 dark:text-red-400 glass:text-red-200 transition-colors cursor-pointer disabled:opacity-50"
            >
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
              </svg>
              Eliminar
            </button>
          </>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-red-600 text-right dark:text-red-400 glass:text-red-200">{error}</p>}
    </li>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-gray-400 glass:rounded-lg glass:bg-black/50 glass:text-white/90">
      <ArchiveIcon className="w-10 h-10 mb-3 opacity-60" />
      <p className="text-sm">{text}</p>
    </div>
  );
}

function ArchiveIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="4" rx="1" />
      <path d="M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8" />
      <path d="M10 12h4" />
    </svg>
  );
}
