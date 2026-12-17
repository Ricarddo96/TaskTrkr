"use client";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { LabelData } from "@/lib/labels";

interface LabelsContextValue {
  /** Etiquetas disponibles, en orden */
  labels: LabelData[];
  /** Acceso rápido por id (los elementos etiquetados solo guardan ids) */
  byId: Map<string, LabelData>;
  /** Añade o reemplaza una etiqueta (tras crearla o editarla) */
  upsertLabel: (label: LabelData) => void;
  removeLabel: (labelId: string) => void;
  /** Etiquetas marcadas en el filtro del buscador (solo las que siguen existiendo) */
  filterIds: Set<string>;
  toggleFilter: (labelId: string) => void;
  clearFilter: () => void;
}

const LabelsContext = createContext<LabelsContextValue | null>(null);

/**
 * Etiquetas de una página y su filtro, compartidos por los elementos etiquetados, el selector
 * y el buscador del Navbar:
 * - /boards/[id]: las etiquetas del tablero (tarjetas y listas).
 * - /boards: las etiquetas del usuario (tableros).
 * Se actualizan al instante tras cada acción y se resincronizan con el servidor cada vez
 * que la página se revalida. Conviene montarlo con un `key` por página/tablero para que el
 * filtro no pase de un tablero a otro.
 */
export function LabelsProvider({
  initialLabels,
  children,
}: {
  initialLabels: LabelData[];
  children: ReactNode;
}) {
  const [labels, setLabels] = useState(initialLabels);
  const [selectedFilter, setSelectedFilter] = useState<string[]>([]);
  // Datos nuevos del servidor (revalidatePath / router.refresh): mandan sobre el estado local
  const [prevInitial, setPrevInitial] = useState(initialLabels);
  if (prevInitial !== initialLabels) {
    setPrevInitial(initialLabels);
    setLabels(initialLabels);
  }

  const value = useMemo<LabelsContextValue>(() => {
    const byId = new Map(labels.map((l) => [l.id, l]));
    return {
      labels,
      byId,
      upsertLabel: (label) =>
        setLabels((prev) =>
          prev.some((l) => l.id === label.id)
            ? prev.map((l) => (l.id === label.id ? label : l))
            : [...prev, label]
        ),
      removeLabel: (labelId) => setLabels((prev) => prev.filter((l) => l.id !== labelId)),
      // Una etiqueta borrada deja de filtrar sin tener que limpiar el estado
      filterIds: new Set(selectedFilter.filter((id) => byId.has(id))),
      toggleFilter: (labelId) =>
        setSelectedFilter((prev) =>
          prev.includes(labelId) ? prev.filter((id) => id !== labelId) : [...prev, labelId]
        ),
      clearFilter: () => setSelectedFilter([]),
    };
  }, [labels, selectedFilter]);

  return <LabelsContext.Provider value={value}>{children}</LabelsContext.Provider>;
}

export function useLabels() {
  return useContext(LabelsContext);
}
