"use client";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type DropAnimation,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useRef, useState, type CSSProperties, type SyntheticEvent, useId } from "react";
import { reorderBoards } from "@/app/actions/boards";
import AssignedLabels from "@/app/components/labels/AssignedLabels";
import { useLabels } from "@/app/components/labels/LabelsContext";
import { hasAnyLabel } from "@/app/components/labels/labelFilter";
import BoardMenu from "./BoardMenu";
import { useBoardTiles, type BoardTileData } from "./BoardTilesContext";

export type { BoardTileData };

const dropAnimation: DropAnimation = {
  duration: 220,
  easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.35" } },
  }),
};

// Evita que interactuar con el menú (o su dropdown en portal) inicie un drag
const stop = (e: SyntheticEvent) => e.stopPropagation();

/** Contenido visual de un tablero (se reutiliza en la grid y en el DragOverlay) */
function BoardTileContent({ board, withMenu }: { board: BoardTileData; withMenu: boolean }) {
  return (
    <>
      {board.bg && (
        <>
          <div className="absolute inset-0">
            <Image
              src={`/img/boards_bg/${board.bg}`}
              alt={`Fondo de ${board.title}`}
              fill
              className="object-cover pointer-events-none select-none"
              sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
              quality={70}
              loading="lazy"
              draggable={false}
            />
          </div>
          <div className="absolute inset-0 bg-linear-to-b from-black/30 to-black/50 dark:from-black/50 dark:to-black/70" aria-hidden />
        </>
      )}
      <AssignedLabels labelIds={board.labelIds} className="absolute top-3 left-4 right-4" />
      <div className="flex-1" />
      <div className="absolute inset-x-0 bottom-0 bg-linear-to-t px-6 py-4 flex items-center justify-between">
        <div className="pr-3 flex-1 min-w-0">
          <h3 className="text-xl font-normal text-white mb-1 line-clamp-2">{board.title}</h3>
          <span className="text-xs text-white/80">{board.createdLabel}</span>
        </div>
        {withMenu && (
          <div
            onPointerDown={stop}
            onMouseDown={stop}
            onTouchStart={stop}
            onKeyDown={stop}
          >
            <BoardMenu boardId={board.id} boardTitle={board.title} />
          </div>
        )}
      </div>
    </>
  );
}

const tileClass =
  "group relative z-10 rounded-2xl shadow-lg hover:shadow-2xl transition-shadow duration-200 ease-out flex flex-col aspect-video overflow-hidden";

const fallbackBg: CSSProperties = { backgroundColor: "rgba(30,30,30,0.8)" };

function SortableBoardTile({
  board,
  suppressClickRef,
}: {
  board: BoardTileData;
  suppressClickRef: React.RefObject<boolean>;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: board.id,
  });

  // El Link debe seguir siendo un enlace para lectores de pantalla (no role="button")
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { role, ...a11yAttributes } = attributes;

  const style: CSSProperties = {
    ...(board.bg ? {} : fallbackBg),
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    transition,
  };

  return (
    <Link
      ref={setNodeRef}
      href={`/boards/${board.id}`}
      style={style}
      {...a11yAttributes}
      {...listeners}
      aria-roledescription="tablero reordenable"
      draggable={false}
      data-dragging={isDragging}
      onClickCapture={(e) => {
        // Si acabamos de soltar un drag, no navegamos
        if (suppressClickRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      className={`board-enter board-tile ${tileClass} touch-manipulation`}
    >
      <BoardTileContent board={board} withMenu />
    </Link>
  );
}

/**
 * Grid reordenable de /boards. Los tableros (con sus cambios optimistas) viven en
 * BoardTilesContext; el filtro por etiqueta del buscador oculta los que no coinciden.
 */
export default function SortableBoardsGrid() {
  // id estable entre servidor y cliente para los atributos aria de dnd-kit
  // (sin él usa un contador global y se produce un hydration mismatch)
  const dndId = useId();
  const tiles = useBoardTiles();
  const items = useMemo(() => tiles?.boards ?? [], [tiles?.boards]);
  const setItems = tiles?.setBoards ?? (() => {});
  const labelsCtx = useLabels();
  const filterIds = labelsCtx?.filterIds;
  const filtering = !!filterIds && filterIds.size > 0;
  // Los índices del arrastre se calculan sobre `items` (todos): mover entre tableros visibles
  // con otros ocultos en medio mantiene el orden relativo de los ocultos
  const visible = useMemo(
    () => (filtering ? items.filter((b) => hasAnyLabel(b.labelIds, filterIds!)) : items),
    [items, filtering, filterIds]
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const suppressClickRef = useRef(false);
  const lastOpRef = useRef(0);

  const sensors = useSensors(
    // Ratón: arrastre tras moverse 6px (un click normal sigue abriendo el tablero)
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Táctil: mantener pulsado 200ms, así el scroll vertical sigue funcionando
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    // Teclado: Espacio para coger/soltar, flechas para mover, Escape para cancelar.
    // Enter se deja libre para abrir el tablero.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    })
  );

  const activeBoard = activeId ? items.find((b) => b.id === activeId) ?? null : null;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
    setError("");
  };

  const finishDrag = () => {
    setActiveId(null);
    // El click que sigue al pointerup no debe navegar
    suppressClickRef.current = true;
    setTimeout(() => {
      suppressClickRef.current = false;
    }, 0);
  };

  const handleDragEnd = async ({ active, over }: DragEndEvent) => {
    finishDrag();
    if (!over || active.id === over.id) return;

    const oldIndex = items.findIndex((b) => b.id === active.id);
    const newIndex = items.findIndex((b) => b.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;

    const snapshot = items;
    const next = arrayMove(items, oldIndex, newIndex);
    setItems(next); // optimista

    const opId = ++lastOpRef.current;
    try {
      const result = await reorderBoards(next.map((b) => b.id));
      if (!result.ok) throw new Error(result.error);
    } catch (err) {
      console.error("Error al reordenar tableros:", err);
      // Solo hacemos rollback si no ha habido otro movimiento después
      if (lastOpRef.current === opId) {
        setItems(snapshot);
        setError(err instanceof Error ? err.message : "Error al guardar el orden");
      }
    }
  };

  return (
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={finishDrag}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            "Pulsa Espacio para coger el tablero, usa las flechas para moverlo y Espacio para soltarlo. Escape cancela.",
        },
      }}
    >
      {error && (
        <p role="alert" className="mb-4 text-sm text-red-200 bg-red-500/20 border border-red-300/30 backdrop-blur-sm rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {filtering && (
        <div className="mb-4 flex flex-wrap items-center gap-3 text-sm text-white/90">
          {visible.length === 0
            ? "Ningún tablero tiene las etiquetas seleccionadas."
            : "Mostrando solo tableros con las etiquetas seleccionadas."}
          <button
            type="button"
            onClick={labelsCtx?.clearFilter}
            className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-white/20 hover:bg-white/30 transition-colors cursor-pointer"
          >
            Quitar filtro
          </button>
        </div>
      )}

      <SortableContext items={visible.map((b) => b.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 gap-6">
          {visible.map((board) => (
            <SortableBoardTile key={board.id} board={board} suppressClickRef={suppressClickRef} />
          ))}
        </div>
      </SortableContext>

      <DragOverlay dropAnimation={dropAnimation}>
        {activeBoard && (
          <div
            className={`board-tile-overlay ${tileClass} h-full cursor-grabbing`}
            style={activeBoard.bg ? undefined : fallbackBg}
          >
            <BoardTileContent board={activeBoard} withMenu={false} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
