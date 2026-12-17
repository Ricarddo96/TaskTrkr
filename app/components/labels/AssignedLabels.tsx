"use client";
import { useLabels } from "./LabelsContext";
import LabelChip from "./LabelChip";

/**
 * Etiquetas asignadas a una tarjeta o lista, en el orden en que se asignaron.
 * Ignora ids que ya no existan (etiqueta borrada antes de que llegue la revalidación).
 */
export default function AssignedLabels({
  labelIds,
  className = "",
}: {
  labelIds: string[];
  className?: string;
}) {
  const byId = useLabels()?.byId;
  const labels = byId ? labelIds.flatMap((id) => byId.get(id) ?? []) : [];
  if (labels.length === 0) return null;

  return (
    <div className={`flex flex-wrap items-center gap-1 min-w-0 ${className}`}>
      {labels.map((label) => (
        <LabelChip key={label.id} label={label} size="sm" />
      ))}
    </div>
  );
}
