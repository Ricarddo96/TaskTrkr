"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BoardFormUpdate } from "./BoardForm";
import ActionMenu, { EditIcon, TrashIcon } from "@/app/components/menu/ActionMenu";

export default function BoardMenu({
  boardId,
  boardTitle,
}: {
  boardId: string;
  boardTitle?: string;
}) {
  const [showEditForm, setShowEditForm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();

  const handleDelete = async () => {
    if (
      !confirm(
        "¿Estás seguro de que quieres borrar este tablero? Se eliminarán todas sus listas y tarjetas."
      )
    ) {
      return;
    }
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(`/api/boards/${boardId}`, { method: "DELETE" });
      if (!response.ok) {
        throw new Error("Error al borrar el tablero");
      }
      router.refresh();
    } catch (err) {
      console.error("Error al borrar", err);
      setError("Error al borrar el tablero");
      setDeleting(false);
    }
  };

  return (
    // El menú vive dentro de un <Link>: los clicks (incluidos los del modal en portal) no deben navegar
    <div className="relative" onClick={(e) => e.stopPropagation()}>
      <ActionMenu
        title={boardTitle}
        ariaLabel="Menú de opciones del tablero"
        triggerIcon="dots"
        tone="light"
        busy={deleting}
        items={[
          {
            key: "edit",
            label: "Editar",
            icon: <EditIcon />,
            closeFirst: true,
            onSelect: () => {
              setError("");
              setShowEditForm(true);
            },
          },
          {
            key: "delete",
            label: "Borrar",
            icon: <TrashIcon />,
            variant: "danger",
            separatorBefore: true,
            closeFirst: true,
            onSelect: handleDelete,
          },
        ]}
      />

      {showEditForm && (
        <BoardFormUpdate
          boardId={boardId}
          onUpdateSuccessAction={() => setShowEditForm(false)}
          closeFormAction={() => setShowEditForm(false)}
        />
      )}

      {error && (
        <div className="absolute right-0 bottom-full mb-2 bg-red-50 border border-red-200 rounded-md p-2 text-red-600 text-xs whitespace-nowrap shadow-md">
          {error}
        </div>
      )}
    </div>
  );
}
