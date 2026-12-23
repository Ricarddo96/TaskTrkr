"use client";
import { useCallback, useState } from "react";
import { restoreCard, deleteArchivedCard } from "@/app/actions/cards";
import { restoreList, deleteArchivedList } from "@/app/actions/lists";
import type { ActionResult } from "@/lib/actionResult";
import SidePanel, { EmptyState, SegmentedTabs } from "../SidePanel";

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
  const total = cards.length + lists.length;
  const close = useCallback(() => setOpen(false), []);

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

      <SidePanel
        open={open}
        onClose={close}
        title="Archivados"
        label="Elementos archivados"
        toolbar={
          <div className="px-5">
            <SegmentedTabs
              label="Tipo de elemento"
              tabs={[
                { id: "cards", label: `Tarjetas (${cards.length})` },
                { id: "lists", label: `Listas (${lists.length})` },
              ]}
              value={tab}
              onChange={setTab}
            />
          </div>
        }
      >
        {tab === "cards" ? (
          cards.length === 0 ? (
            <Empty text="No hay tarjetas archivadas" />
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
          <Empty text="No hay listas archivadas" />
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
      </SidePanel>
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

function Empty({ text }: { text: string }) {
  return <EmptyState text={text} icon={<ArchiveIcon className="w-10 h-10 mb-3 opacity-60" />} />;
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
