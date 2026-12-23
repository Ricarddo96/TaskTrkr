"use client";
import {
  DndContext,
  DragCancelEvent,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
  closestCenter,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  DragOverEvent,
} from "@dnd-kit/core";
import { reorderCard } from "@/app/actions/cards";
import { reorderList } from "@/app/actions/lists";
import DroppableBoard from "./DroppableBoard";
import { useCallback, useEffect, useMemo, useRef, useState, useId } from "react";
import { useRouter } from "next/navigation";
import { BoardActions, BoardActionsContext } from "./BoardActionsContext";
import { useBoardSearch } from "./BoardSearchContext";
import { useRefreshOnLeave } from "./useRefreshOnLeave";
import { useBoardSync } from "./BoardSyncContext";
import type { ActionResult } from "@/lib/actionResult";
import AssignedLabels from "@/app/components/labels/AssignedLabels";
import LabelPicker, { type LabelPickerActions } from "@/app/components/labels/LabelPicker";
import { LABEL_LIMITS, type LabelTarget } from "@/lib/labels";
import { createLabel, deleteLabel, setCardLabel, setListLabel, updateLabel } from "@/app/actions/labels";

/** Lanza si la acción falló, para que el .catch() haga el rollback optimista. */
const throwIfFailed = (result: ActionResult) => {
  if (!result.ok) throw new Error(result.error);
};

export interface BoardWithDragDropProps {
  board: {
    id: string;
    title: string;
    lists: Array<{
      id: string;
      title: string;
      labelIds: string[];
      cards: Array<{
        id: string;
        title: string;
        description: string | null;
        done: boolean;
        labelIds: string[];
      }>;
    }>;
  };
}

type BoardData = BoardWithDragDropProps["board"];

/** Mismos datos: no hace falta volver a pintar (ni perder el estado local por nada). */
const sameBoard = (a: BoardData, b: BoardData) => a === b || JSON.stringify(a) === JSON.stringify(b);
type CardPosition = { listId: string; index: number };

function findCard(board: BoardData, cardId: string): CardPosition | null {
  for (const list of board.lists) {
    const index = list.cards.findIndex((c) => c.id === cardId);
    if (index !== -1) return { listId: list.id, index };
  }
  return null;
}

/** Pone o quita un id de una lista de ids (devuelve la misma si no cambia nada). */
function toggleId(ids: string[], id: string, assigned: boolean) {
  if (ids.includes(id) === assigned) return ids;
  return assigned ? [...ids, id] : ids.filter((x) => x !== id);
}

/** Deja la tarjeta en esa posición, esté donde esté ahora. */
function placeCard(board: BoardData, cardId: string, to: CardPosition): BoardData {
  const from = findCard(board, cardId);
  if (!from || (from.listId === to.listId && from.index === to.index)) return board;
  if (!board.lists.some((l) => l.id === to.listId)) return board;

  const card = board.lists.find((l) => l.id === from.listId)!.cards[from.index];
  const lists = board.lists.map((list) => {
    if (list.id !== from.listId && list.id !== to.listId) return list;
    const cards = list.cards.filter((c) => c.id !== cardId);
    if (list.id === to.listId) cards.splice(to.index, 0, card);
    return { ...list, cards };
  });
  return { ...board, lists };
}

// Función de detección de colisión fuera del componente
const customCollisionDetection = (
  args: Parameters<typeof closestCenter>[0]
) => {
  const activeType = args.active?.data?.current?.type;

  if (activeType === "List") {
    const filteredArgs = {
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (c) => c.data?.current?.type === "List"
      ),
    };
    return closestCenter(filteredArgs);
  }

  if (activeType === "Card") {
    const filteredArgs = {
      ...args,
      droppableContainers: args.droppableContainers.filter(
        (c) =>
          c.data?.current?.type === "CardDropZone" ||
          c.data?.current?.type === "Card"
      ),
    };
    const pointerHits = pointerWithin(filteredArgs);
    const pointer = args.pointerCoordinates;
    if (!pointer || pointerHits.length === 0) return closestCenter(filteredArgs);

    const containers = filteredArgs.droppableContainers;
    const hits = pointerHits.map((hit) => containers.find((c) => c.id === hit.id));
    const cardHit = hits.findIndex((c) => c?.data.current?.type === "Card");
    if (cardHit !== -1) return [pointerHits[cardHit]];

    // El puntero está en un hueco de la lista. Sin esto, soltar entre dos tarjetas la mandaría al final.
    const listId = hits[0]?.data.current?.listId;
    const cards = containers.filter(
      (c) => c.data.current?.type === "Card" && c.data.current?.listId === listId
    );
    const lastBottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? -Infinity));
    // Bajo la última tarjeta de otra lista: se añade al final
    const appends = pointer.y > lastBottom && args.active.data.current?.listId !== listId;
    if (cards.length === 0 || appends) return pointerHits;

    const { x, y } = pointer;
    return closestCenter({
      ...filteredArgs,
      droppableContainers: cards,
      collisionRect: { top: y, bottom: y, left: x, right: x, width: 0, height: 0 },
    });
  }

  return closestCenter(args);
};

export default function BoardWithDragDrop({ board }: BoardWithDragDropProps) {
  // id estable entre servidor y cliente para los atributos aria de dnd-kit
  // (sin él usa un contador global y se produce un hydration mismatch)
  const dndId = useId();
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 2 },
    })
  );

  const router = useRouter();
  const sync = useBoardSync();
  const [boardData, setBoardData] = useState<BoardData>(board);
  const [activeListId, setActiveListId] = useState<string | null>(null);
  const [activeCardId, setActiveCardId] = useState<string | null>(null);
  const [labelPickerTarget, setLabelPickerTarget] = useState<LabelTarget | null>(null);
  const closeLabelPicker = useCallback(() => setLabelPickerTarget(null), []);

  const lastCardMoveOpIdRef = useRef(0);
  // Posición al empezar el arrastre. No sirve `active.data`: handleDragOver cambia la tarjeta
  // de lista y, al soltar, su listId ya es el de destino.
  const dragOriginRef = useRef<CardPosition | null>(null);

  // reorderCard no revalida (ver app/actions/cards.ts)
  const trackChange = useRefreshOnLeave();
  // Además de refrescar al salir, marca la acción como actividad local: mientras dura no se
  // aplican datos del servidor, que se calcularon antes de ese cambio y lo deshacerían
  const track = useCallback(
    <T,>(change: Promise<T>) => trackChange(sync.track(change)),
    [trackChange, sync]
  );

  // Datos nuevos del servidor (revalidación o cambios de otros usuarios). Se ignoran mientras
  // el usuario arrastra o tiene acciones sin terminar (se vuelven a pedir al quedar libre) y
  // si no traen ningún cambio (ver boardSync.ts)
  useEffect(() => {
    if (!sync.acceptServerData()) return;
    setBoardData((prev) => (sameBoard(prev, board) ? prev : board));
  }, [board, sync]);

  // Un arrastre es actividad local desde que empieza hasta que se suelta o se cancela
  const endDragRef = useRef<(() => void) | null>(null);
  const endDrag = useCallback(() => {
    endDragRef.current?.();
    endDragRef.current = null;
  }, []);
  useEffect(() => endDrag, [endDrag]);

  // Publica el estado vivo del tablero para el buscador del Navbar
  const boardSearch = useBoardSearch();
  const publishLists = boardSearch?.setLists;
  useEffect(() => {
    publishLists?.(boardData.lists);
  }, [boardData.lists, publishLists]);

  // Actualizaciones optimistas usadas por tarjetas / listas vía contexto
  const boardActions = useMemo<BoardActions>(
    () => ({
      setCardDone: (cardId, done) =>
        setBoardData((prev) => ({
          ...prev,
          lists: prev.lists.map((list) => ({
            ...list,
            cards: list.cards.map((c) => (c.id === cardId ? { ...c, done } : c)),
          })),
        })),
      toggleCardLabel: (cardId, labelId, assigned) =>
        setBoardData((prev) => ({
          ...prev,
          lists: prev.lists.map((list) => ({
            ...list,
            cards: list.cards.map((c) =>
              c.id === cardId ? { ...c, labelIds: toggleId(c.labelIds, labelId, assigned) } : c
            ),
          })),
        })),
      toggleListLabel: (listId, labelId, assigned) =>
        setBoardData((prev) => ({
          ...prev,
          lists: prev.lists.map((list) =>
            list.id === listId
              ? { ...list, labelIds: toggleId(list.labelIds, labelId, assigned) }
              : list
          ),
        })),
      removeCard: (cardId) =>
        setBoardData((prev) => ({
          ...prev,
          lists: prev.lists.map((list) => ({
            ...list,
            cards: list.cards.filter((c) => c.id !== cardId),
          })),
        })),
      removeList: (listId) =>
        setBoardData((prev) => ({
          ...prev,
          lists: prev.lists.filter((l) => l.id !== listId),
        })),
      openLabelPicker: setLabelPickerTarget,
    }),
    []
  );

  const handleCardDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const cardId = active.id as string;
    const origin = dragOriginRef.current;
    dragOriginRef.current = null;

    const current = findCard(boardData, cardId);
    if (!origin || !current) return;

    // Sin destino vuelve al origen; sobre sí misma se queda donde la dejó handleDragOver
    let destination = over ? current : origin;
    if (over && over.id !== cardId) {
      const targetList = boardData.lists.find((list) => list.id === over.data.current?.listId);
      if (targetList) {
        // La card toma la posición de aquella sobre la que se suelta (misma semántica que arrayMove).
        // Si no se suelta sobre ninguna, va al final.
        const overIndex = targetList.cards.findIndex((c) => c.id === over.id);
        const end = targetList.cards.length - (targetList.id === current.listId ? 1 : 0);
        destination = { listId: targetList.id, index: overIndex !== -1 ? overIndex : end };
      }
    }

    setBoardData((prev) => placeCard(prev, cardId, destination));
    // Se compara con el origen, no con la posición actual, que handleDragOver ya cambió
    if (destination.listId === origin.listId && destination.index === origin.index) return;

    const opId = ++lastCardMoveOpIdRef.current;
    track(reorderCard(cardId, destination.listId, destination.index))
      .then(throwIfFailed)
      .catch((error) => {
        console.error("Error al mover la tarjeta:", error);
        if (lastCardMoveOpIdRef.current === opId) {
          setBoardData((prev) => placeCard(prev, cardId, origin));
        } else {
          // Hay movimientos posteriores: la posición de origen ya no vale, manda el servidor
          router.refresh();
        }
      });
  };

  const handleListDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeListId = active.id as string;
    const overListId = over.id as string;

    const activeListIndex = boardData.lists.findIndex(
      (l) => l.id === activeListId
    );
    const overListIndex = boardData.lists.findIndex((l) => l.id === overListId);

    if (
      activeListId === overListId ||
      activeListIndex === -1 ||
      overListIndex === -1
    ) {
      return;
    }

    const previousBoardData = boardData;

    // Reordenamiento inmediato
    const newLists = [...boardData.lists];
    const [removed] = newLists.splice(activeListIndex, 1);
    newLists.splice(overListIndex, 0, removed);
    setBoardData({ ...boardData, lists: newLists });

    // Persistir en servidor
    track(reorderList(activeListId, overListIndex))
      .then(throwIfFailed)
      .catch((error) => {
        console.error("Error al mover la lista:", error);
        setBoardData(previousBoardData);
      });
  };

  const handleDragStart = (event: DragStartEvent) => {
    endDrag();
    endDragRef.current = sync.begin();
    if (event.active.data.current?.type === "List") {
      setActiveListId(event.active.id as string);
    }
    if (event.active.data.current?.type === "Card") {
      const cardId = event.active.id as string;
      dragOriginRef.current = findCard(boardData, cardId);
      setActiveCardId(cardId);
    }
  };

  // Escape o gesto interrumpido: deshace lo que haya movido handleDragOver
  const handleDragCancel = ({ active }: DragCancelEvent) => {
    const origin = dragOriginRef.current;
    if (origin) setBoardData((prev) => placeCard(prev, active.id as string, origin));
    dragOriginRef.current = null;
    setActiveListId(null);
    setActiveCardId(null);
    endDrag();
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;

    if (!over) return;

    const activeType = active.data.current?.type;
    if (activeType !== "Card") return;

    const cardId = active.id as string;
    const overId = over.id as string;
    const sourceListId = active.data.current?.listId as string;
    const targetListId = over.data.current?.listId as string;

    if (!sourceListId || !targetListId) return;

    // Si la card está en la misma lista, no hacemos nada
    // (useSortable maneja el reordenamiento dentro de la misma lista)
    if (sourceListId === targetListId) return;

    // Actualización optimista: mover la card entre listas en tiempo real
    setBoardData((prev) => {
      const sourceList = prev.lists.find((list) => list.id === sourceListId);
      const targetList = prev.lists.find((list) => list.id === targetListId);
      
      if (!sourceList || !targetList) return prev;

      const cardToMove = sourceList.cards.find((c) => c.id === cardId);
      if (!cardToMove) return prev;

      // Verificar si la card ya está en la lista de destino
      const isCardAlreadyInTarget = targetList.cards.some(
        (card) => card.id === cardId
      );

      // Si ya está en la lista destino, no hacer nada
      // (evita actualizaciones innecesarias)
      if (isCardAlreadyInTarget) return prev;

      // Calcular el índice donde insertar la card
      let insertIndex = targetList.cards.length;

      // Si el overId es una card (no el dropzone), calcular posición relativa
      if (overId !== targetListId) {
        const overCardIndex = targetList.cards.findIndex(
          (c) => c.id === overId
        );
        if (overCardIndex !== -1) {
          insertIndex = overCardIndex;
        }
      }

      // Crear las nuevas listas con la card movida
      const newLists = prev.lists.map((list) => {
        // Remover la card de la lista de origen
        if (list.id === sourceListId) {
          return {
            ...list,
            cards: list.cards.filter((c) => c.id !== cardId),
          };
        }
        // Agregar la card en la posición correcta de la lista de destino
        if (list.id === targetListId) {
          const newCards = [...list.cards];
          newCards.splice(insertIndex, 0, cardToMove);
          return {
            ...list,
            cards: newCards,
          };
        }
        return list;
      });

      return { ...prev, lists: newLists };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const dragType = event.active.data.current?.type;

    if (dragType === "Card") {
      handleCardDragEnd(event);
    } else if (dragType === "List") {
      handleListDragEnd(event);
    }
    setActiveListId(null);
    setActiveCardId(null);
    // Después de handleCardDragEnd/handleListDragEnd: su acción ya cuenta como actividad
    endDrag();
  };

  // Etiquetas actuales del elemento del selector; undefined si ya no está en el tablero
  // (borrado o archivado con el selector abierto): entonces no se pinta
  const labelPickerIds = !labelPickerTarget
    ? undefined
    : labelPickerTarget.kind === "list"
      ? boardData.lists.find((l) => l.id === labelPickerTarget.id)?.labelIds
      : boardData.lists
          .flatMap((l) => l.cards)
          .find((c) => c.id === labelPickerTarget.id)?.labelIds;

  const labelPickerActions = useMemo<LabelPickerActions | null>(() => {
    if (!labelPickerTarget) return null;
    const { kind, id } = labelPickerTarget;
    return {
      toggleLocal: (labelId, assigned) =>
        kind === "card"
          ? boardActions.toggleCardLabel(id, labelId, assigned)
          : boardActions.toggleListLabel(id, labelId, assigned),
      // setCardLabel / setListLabel no revalidan: trackChange refresca al salir del tablero
      persist: (labelId, assigned) =>
        track(
          kind === "card" ? setCardLabel(id, labelId, assigned) : setListLabel(id, labelId, assigned)
        ),
      create: (name, color) => createLabel(board.id, name, color, labelPickerTarget),
      update: updateLabel,
      remove: deleteLabel,
    };
  }, [labelPickerTarget, boardActions, track, board.id]);

  const activeList = activeListId
    ? boardData.lists.find((list) => list.id === activeListId)
    : null;

  const activeCard = activeCardId
    ? boardData.lists
        .flatMap((list) => list.cards)
        .find((card) => card.id === activeCardId)
    : null;

  return (
    <BoardActionsContext.Provider value={boardActions}>
    <DndContext
      id={dndId}
      sensors={sensors}
      collisionDetection={customCollisionDetection}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <DroppableBoard board={boardData} />
      <DragOverlay dropAnimation={null}>
        {activeList && (
          <div className="w-[300px] min-w-[300px] bg-white/70 dark:bg-gray-900/70 backdrop-blur-lg rounded-lg shadow-2xl flex flex-col rotate-1 opacity-95">
            <div className="p-4 pb-3 border-b border-gray-200 dark:border-white/10 select-none">
              <AssignedLabels labelIds={activeList.labelIds} className="mb-2" />
              <h3 className="font-semibold text-gray-800 dark:text-gray-100 text-lg flex-1 pr-2">
                {activeList.title}
              </h3>
            </div>
            <div className="flex flex-col flex-1 px-4 pt-3 pb-1">
              {activeList.cards.length === 0 ? (
                <div className="text-gray-400 italic text-sm p-2">
                  Sin tarjetas
                </div>
              ) : (
                <ul className="space-y-2 overflow-hidden">
                  {activeList.cards.slice(0, 3).map((card) => (
                    <li
                      key={card.id}
                      className="bg-gray-100/50 dark:bg-gray-700/50 px-3 py-2 rounded shadow-sm min-w-0 overflow-hidden"
                    >
                      <div className="font-medium text-gray-800 dark:text-gray-100 truncate">
                        {card.title}
                      </div>
                    </li>
                  ))}
                  {activeList.cards.length > 3 && (
                    <li className="text-gray-400 text-sm px-3">
                      +{activeList.cards.length - 3} más
                    </li>
                  )}
                </ul>
              )}
            </div>
          </div>
        )}
        {activeCard && (
          <div className="bg-white/80 dark:bg-gray-800/90 backdrop-blur-sm px-3 py-2 rounded shadow-2xl rotate-2 opacity-95 min-w-[280px] max-w-[280px] cursor-grabbing overflow-hidden">
            <AssignedLabels labelIds={activeCard.labelIds} className="mb-1.5" />
            <div className="font-medium text-gray-800 dark:text-gray-100 truncate">{activeCard.title}</div>
            {activeCard.description && (
              <div className="text-sm text-gray-600 dark:text-gray-300 mt-1 truncate">
                {activeCard.description}
              </div>
            )}
          </div>
        )}
      </DragOverlay>
    </DndContext>
    {labelPickerTarget && labelPickerIds && labelPickerActions && (
      <LabelPicker
        assignedIds={labelPickerIds}
        actions={labelPickerActions}
        texts={{
          title: labelPickerTarget.kind === "card" ? "Etiquetas de la tarjeta" : "Etiquetas de la lista",
          empty: "Este tablero aún no tiene etiquetas.",
          confirmDelete: "¿Borrar esta etiqueta? Se quitará de todas las tarjetas y listas del tablero.",
        }}
        limit={LABEL_LIMITS.perBoard}
        onClose={closeLabelPicker}
      />
    )}
    </BoardActionsContext.Provider>
  );
}
