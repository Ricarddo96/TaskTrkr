"use client";
import { useState } from "react";
import { deleteCard } from "../../actions/cards";
import { CardFormUpdate } from "./CardForm";
import ActionMenu, { EditIcon, TagIcon, TrashIcon } from "@/app/components/menu/ActionMenu";
import { useBoardActions } from "@/app/components/boards/BoardActionsContext";

export default function CardMenu({
  cardId,
  currentTitle,
  currentDescription,
}: {
  cardId: string;
  currentTitle: string;
  currentDescription?: string | null;
}) {
  const [showEditForm, setShowEditForm] = useState(false);
  const boardActions = useBoardActions();
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  const handleDelete = async () => {
    if (!confirm("¿Estás seguro de que quieres borrar esta tarjeta?")) {
      return;
    }
    setDeleting(true);
    setError("");
    try {
      const result = await deleteCard(cardId);
      if (!result.ok) {
        setError(result.error);
        setDeleting(false);
      }
    } catch (err) {
      console.error("Error al borrar la tarjeta", err);
      setError("Error al borrar la tarjeta");
      setDeleting(false);
    }
  };

  return (
    <div className="relative">
      <ActionMenu
        title={currentTitle}
        ariaLabel="Menú de opciones de la tarjeta"
        triggerIcon="lines"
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
            key: "labels",
            label: "Etiquetas",
            icon: <TagIcon />,
            closeFirst: true,
            onSelect: () => {
              setError("");
              boardActions?.openLabelPicker({ kind: "card", id: cardId });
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
        <CardFormUpdate
          cardId={cardId}
          currentTitle={currentTitle}
          currentDescription={currentDescription}
          onUpdateSuccessAction={() => setShowEditForm(false)}
          closeFormAction={() => setShowEditForm(false)}
        />
      )}

      {error && (
        <div className="absolute right-0 top-full mt-1 bg-red-50 border border-red-200 dark:bg-red-950 dark:border-red-900 rounded-md p-2 text-red-600 dark:text-red-300 text-xs z-50 whitespace-nowrap">
          {error}
        </div>
      )}
    </div>
  );
}
