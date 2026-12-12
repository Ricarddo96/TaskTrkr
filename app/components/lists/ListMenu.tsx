"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { archiveList, deleteList } from "../../actions/lists";
import { ListFormUpdate } from "./ListForm";
import { useBoardActions } from "@/app/components/boards/BoardActionsContext";
import ActionMenu, { ArchiveIcon, EditIcon, TrashIcon } from "@/app/components/menu/ActionMenu";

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
  const router = useRouter();
  const boardActions = useBoardActions();

  const handleArchive = async () => {
    setError("");
    try {
      await archiveList(listId);
      boardActions?.removeList(listId);
      router.refresh();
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
      await deleteList(listId);
      router.refresh();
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
        <div className="absolute right-0 top-full mt-1 bg-red-50 border border-red-200 rounded-md p-2 text-red-600 text-xs z-50 whitespace-nowrap">
          {error}
        </div>
      )}
    </div>
  );
}
