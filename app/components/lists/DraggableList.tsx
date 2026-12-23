import DroppableList from "./DroppableList";
import ListMenu from "./ListMenu";
import { useSortable } from "@dnd-kit/sortable";
import type { CSSProperties } from "react";
import AssignedLabels from "@/app/components/labels/AssignedLabels";
import { useBoardRole } from "@/app/components/boards/BoardRoleContext";

interface DraggableListProps {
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
}

export default function DraggableList(list: DraggableListProps) {
  const { canEdit } = useBoardRole();
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useSortable({
      id: list.id,
      disabled: !canEdit,
      data: {
        type: "List",
        listId: list.id,
      },
    });

  const style: CSSProperties = {
    // Cuando se arrastra, el elemento original permanece invisible
    // El DragOverlay se encarga de seguir el cursor
    // El reordenamiento se hace de forma síncrona para que aparezca instantáneamente al soltar
    transform: transform
      ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
      : undefined,
    transition: "none", // Sin transiciones - movimiento instantáneo
    opacity: isDragging ? 0.2 : 1, // Invisible durante el drag
    pointerEvents: isDragging ? "none" : "auto",
    zIndex: isDragging ? 0 : 0,
    transformOrigin: "0 0",
    willChange: "transform",
    
  };

  return (
    <div
      key={list.id}
      className="list-enter w-full md:w-[300px] md:min-w-[300px] bg-white/80 dark:bg-gray-900/80 backdrop-blur-lg rounded-lg shadow-lg flex flex-col"
      ref={setNodeRef}
      data-list-id={list.id}
      style={style}
      {...attributes}
      data-dragging={isDragging ? "true" : "false"}
    >
      <div
        className={`flex justify-between items-center p-4 pb-3 border-b border-gray-200 dark:border-white/10 select-none ${
          canEdit ? "cursor-grab active:cursor-grabbing" : ""
        }`}
        {...(canEdit ? listeners : undefined)}
      >
        <div className="flex-1 min-w-0 pr-2">
          <AssignedLabels labelIds={list.labelIds} className="mb-1.5" />
          <h3 className="font-semibold text-gray-800 dark:text-gray-100 text-lg truncate">
            {list.title}
          </h3>
        </div>
        {canEdit && (
          <div
            onClick={(e) => {
              e.stopPropagation();
            }}
          >
            <ListMenu listId={list.id} listTitle={list.title} />
          </div>
        )}
      </div>
      <DroppableList
        key={list.id}
        listId={list.id}
        cards={list.cards}
      />
    </div>
  );
}
