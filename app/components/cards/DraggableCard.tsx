"use client";
import { useSortable } from "@dnd-kit/sortable";
import { useRouter } from "next/navigation";
import CardMenu from "./CardMenu";
import type { CSSProperties, PointerEvent } from "react";
import { memo, useState } from "react";
import { archiveCard, setCardDone } from "@/app/actions/cards";
import { useBoardActions } from "@/app/components/boards/BoardActionsContext";
import { useBoardSync } from "@/app/components/boards/BoardSyncContext";
import AssignedLabels from "@/app/components/labels/AssignedLabels";
import { useBoardRole } from "@/app/components/boards/BoardRoleContext";

// Evita que pulsar los controles de la card inicie un drag (dnd-kit escucha onPointerDown)
const stopDrag = (e: PointerEvent) => e.stopPropagation();

interface DraggableCardProps {
  id: string;
  title: string;
  description?: string | null;
  done: boolean;
  labelIds: string[];
  listId: string;
}

function DraggableCard({
  id,
  title,
  description,
  done,
  labelIds,
  listId,
}: DraggableCardProps) {
  const router = useRouter();
  const { canEdit } = useBoardRole();
  const sync = useBoardSync();
  const boardActions = useBoardActions();
  const [archiving, setArchiving] = useState(false);
  const [exiting, setExiting] = useState(false);

  const handleToggleDone = async () => {
    const next = !done;
    boardActions?.setCardDone(id, next); // optimista
    try {
      const result = await sync.track(setCardDone(id, next));
      if (!result.ok) throw new Error(result.error);
    } catch (error) {
      console.error("Error al actualizar la tarjeta", error);
      boardActions?.setCardDone(id, !next); // rollback
    }
  };

  const handleArchive = async () => {
    setArchiving(true);
    // Actividad local hasta que acaba la animación: no se aplican datos del servidor antes,
    // o la tarjeta desaparecería de golpe sin verse la animación
    const endActivity = sync.begin();
    try {
      const result = await archiveCard(id);
      if (!result.ok) throw new Error(result.error);
      // Lanza la animación de salida y espera a que termine antes de quitar del DOM
      setExiting(true);
      setTimeout(() => {
        boardActions?.removeCard(id);
        router.refresh();
        endActivity();
      }, 420);
    } catch (error) {
      console.error("Error al archivar la tarjeta", error);
      setArchiving(false);
      endActivity();
    }
  };

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    isDragging,
  } = useSortable({
    id,
    disabled: !canEdit,
    data: {
      type: "Card",
      listId: listId,
    },
  });

  // Estilo sin animaciones - comportamiento instantáneo como Trello
  const style: CSSProperties = {
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    transition: undefined, // Sin transiciones - movimiento instantáneo
    opacity: isDragging ? 0.5 : 1,
    zIndex: isDragging ? 50 : 0,
    width: "100%",
    boxSizing: "border-box",
    transformOrigin: "0 0",
    willChange: "transform",
  };
  return (
    <li
      ref={setNodeRef}
      data-card-id={id}
      style={style}
      {...attributes}
      {...(canEdit ? listeners : undefined)}
      className={`card-enter bg-gray-100/60 dark:bg-gray-700/60 px-3 py-2 rounded shadow-sm hover:shadow-md transition-shadow min-w-0 ${
        canEdit ? "cursor-pointer active:cursor-grabbing" : ""
      }`}
      data-exiting={exiting ? "true" : "false"}
    >
      <div className="flex items-start min-w-0">
        {/* Checkbox "hecho", alineado a la izquierda */}
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-disabled={!canEdit}
          disabled={!canEdit}
          aria-label={done ? "Marcar como pendiente" : "Marcar como hecha"}
          title={done ? "Marcar como pendiente" : "Marcar como hecha"}
          onPointerDown={stopDrag}
          onClick={(e) => {
            e.stopPropagation();
            handleToggleDone();
          }}
          className="card-check mt-0.5 shrink-0"
          data-checked={done}
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3.5 8.5l3 3 6-7" />
          </svg>
        </button>

        <div className="flex-1 min-w-0">
          <AssignedLabels labelIds={labelIds} className="mb-1.5 mt-0.5" />
          <div
            className={`font-medium truncate transition-colors duration-300 ${
              done ? "text-gray-500 dark:text-gray-400 line-through decoration-gray-400" : "text-gray-800 dark:text-gray-100"
            }`}
          >
            {title}
          </div>
          {description && (
            <div
              className={`text-sm mt-1 truncate transition-colors duration-300 ${
                done ? "text-gray-400" : "text-gray-600 dark:text-gray-300"
              }`}
            >
              {description}
            </div>
          )}
        </div>

        {canEdit && (
          <div className="ml-2" onClick={(e) => e.stopPropagation()} onPointerDown={stopDrag}>
            <CardMenu
              cardId={id}
              currentTitle={title}
              currentDescription={description}
            />
          </div>
        )}
      </div>

      {/* Botón archivar: aparece (deslizándose) solo cuando la card está hecha */}
      {canEdit && (
      <div className="card-archive-reveal" data-open={done} aria-hidden={!done}>
        <div className="flex justify-end pt-2">
          <button
            type="button"
            tabIndex={done ? 0 : -1}
            onPointerDown={stopDrag}
            onClick={(e) => {
              e.stopPropagation();
              handleArchive();
            }}
            disabled={archiving}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-gray-600 bg-white/70 hover:bg-white hover:text-gray-900 dark:text-gray-200 dark:bg-white/10 dark:hover:bg-white/20 dark:hover:text-white shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="4" rx="1" />
              <path d="M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8M10 12h4" />
            </svg>
            {archiving ? "Archivando..." : "Archivar"}
          </button>
        </div>
      </div>
      )}
    </li>
  );
}

export default memo(DraggableCard);
