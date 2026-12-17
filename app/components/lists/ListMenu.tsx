"use client";
import { useState } from "react";
import { archiveList, deleteList } from "../../actions/lists";
import { ListFormUpdate } from "./ListForm";
import { useBoardActions } from "@/app/components/boards/BoardActionsContext";
import ActionMenu, { ArchiveIcon, EditIcon, TagIcon, TrashIcon } from "@/app/components/menu/ActionMenu";

export default function ListMenu({
  listId,
  listTitle,
}: {
  listId: string;
  listTitle?: string;
}) {
  const [showEditForm, setShowEditForm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const boardActions = useBoardActions();

  const handleArchive = async () => {
    setError("");
    try {
      const result = await archiveList(listId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      boardActions?.removeList(listId);
    } catch (err) {
      console.error("Error al archivar", err);
      setError("Error al archivar la lista");
    }
  };

  const handleDelete = async () => {
    if (!confirm("¿Estás seguro de que quieres borrar esta lista? Esta acción no se puede deshacer.")) {
      return;
    }
    setDeleting(true);
    setError("");
    try {
      const result = await deleteList(listId);
      if (!result.ok) {
        setError(result.error);
        setDeleting(false);
      }
    } catch (err) {
      console.error("Error al borrar", err);
      setError("Error al borrar la lista");
      setDeleting(false);
    }
  };

  return (
    <div className="relative">
      <ActionMenu
        title={listTitle}
        ariaLabel="Menú de opciones de la lista"
        triggerIcon="dots"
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
              boardActions?.openLabelPicker({ kind: "list", id: listId });
            },
          },
          {
            key: "archive",
            label: "Archivar",
            busyLabel: "Archivando...",
            icon: <ArchiveIcon />,
            onSelect: handleArchive,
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
        <ListFormUpdate
          listId={listId}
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
