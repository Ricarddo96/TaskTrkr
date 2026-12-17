"use client";
import { BoardWithDragDropProps } from "./BoardWithDragDrop";
import { rectSortingStrategy, SortableContext } from "@dnd-kit/sortable";
import DraggableList from "../lists/DraggableList";
import { memo, useMemo } from "react";
import { useLabels } from "@/app/components/labels/LabelsContext";
import { filterLists } from "@/app/components/labels/labelFilter";

function DroppableBoard({ board }: BoardWithDragDropProps) {
  const boardLabels = useLabels();
  const filterIds = boardLabels?.filterIds;

  // Filtro por etiqueta del buscador: solo se pintan listas y tarjetas que coinciden.
  // El estado completo sigue en BoardWithDragDrop, así que los índices de arrastre
  // (calculados sobre todas las tarjetas) siguen siendo válidos con tarjetas ocultas.
  const visibleLists = useMemo(
    () => (filterIds ? filterLists(board.lists, filterIds) : board.lists),
    [board.lists, filterIds]
  );
  const filtering = !!filterIds && filterIds.size > 0;

  // Memoizar el array de IDs para evitar recreaciones innecesarias
  const listIds = useMemo(
    () => visibleLists.map((list) => list.id),
    [visibleLists]
  );

  return (
    <SortableContext items={listIds} strategy={rectSortingStrategy}>
      {board.lists.length === 0 ? (
        <div className="text-white bg-white/10 p-4 rounded-lg backdrop-blur-sm border-dashed border-white/20">
          No hay listas en este tablero. Empieza creando una.
        </div>
      ) : visibleLists.length === 0 ? (
        <div className="flex flex-wrap items-center gap-3 text-white bg-white/10 p-4 rounded-lg backdrop-blur-sm">
          Ninguna lista ni tarjeta tiene las etiquetas seleccionadas.
          <button
            type="button"
            onClick={boardLabels?.clearFilter}
            className="px-3 py-1 rounded-md text-sm font-medium bg-white/20 hover:bg-white/30 transition-colors cursor-pointer"
          >
            Quitar filtro
          </button>
        </div>
      ) : (
        <>
          {filtering && (
            <div className="mb-2 flex flex-wrap items-center gap-3 text-sm text-white/90">
              Mostrando solo listas y tarjetas con las etiquetas seleccionadas.
              <button
                type="button"
                onClick={boardLabels?.clearFilter}
                className="px-2.5 py-0.5 rounded-md text-xs font-medium bg-white/20 hover:bg-white/30 transition-colors cursor-pointer"
              >
                Quitar filtro
              </button>
            </div>
          )}
          <div className="flex flex-col gap-4 md:flex-row md:flex-nowrap md:space-x-4 md:overflow-x-auto items-start p-2 min-h-[calc(100vh-100px)]">
            {visibleLists.map((list) => (
              <DraggableList key={list.id} {...list} />
            ))}
          </div>
        </>
      )}
    </SortableContext>
  );
}

export default memo(DroppableBoard);
