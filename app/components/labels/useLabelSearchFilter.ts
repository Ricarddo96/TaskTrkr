"use client";
import { useMemo } from "react";
import type { SearchFilter } from "@/app/components/search/NavSearch";
import { LABEL_COLORS } from "@/lib/labels";
import { labelText } from "./LabelChip";
import { useLabels } from "./LabelsContext";

/**
 * Filtro por etiqueta para NavSearch a partir de LabelsContext (el mismo estado que usa
 * la página para ocultar lo que no coincide). undefined si no hay etiquetas.
 */
export function useLabelSearchFilter(): SearchFilter | undefined {
  const ctx = useLabels();
  return useMemo(() => {
    if (!ctx || ctx.labels.length === 0) return undefined;
    return {
      title: "Filtrar por etiqueta",
      options: ctx.labels.map((label) => ({
        id: label.id,
        label: labelText(label),
        text: label.name,
        color: LABEL_COLORS[label.color].hex,
      })),
      selected: [...ctx.filterIds],
      onToggle: ctx.toggleFilter,
      onClear: ctx.clearFilter,
    };
  }, [ctx]);
}
