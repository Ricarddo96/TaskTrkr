"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import NavSearch, { type SearchItem } from "@/app/components/search/NavSearch";
import { useLabelSearchFilter } from "@/app/components/labels/useLabelSearchFilter";
import { useBoardTiles } from "./BoardTilesContext";

/**
 * Buscador de la página /boards: encuentra tableros en tiempo real y abre el elegido.
 * El filtro por etiqueta también oculta los tableros de la grid (mismo LabelsContext).
 */
export default function BoardsSearch() {
  const router = useRouter();
  const boards = useBoardTiles()?.boards;
  const filter = useLabelSearchFilter();

  const items = useMemo<SearchItem[]>(
    () =>
      (boards ?? []).map((b) => ({
        id: b.id,
        kind: "board",
        title: b.title,
        badge: b.createdLabel,
        tags: b.labelIds,
      })),
    [boards]
  );

  return (
    <NavSearch
      items={items}
      filter={filter}
      placeholder="Buscar tableros…"
      ariaLabel="Buscar tableros"
      onSelect={(item) => router.push(`/boards/${item.id}`)}
    />
  );
}
