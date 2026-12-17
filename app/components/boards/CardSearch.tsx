"use client";
import { useMemo } from "react";
import NavSearch, { scrollAndFlash, type SearchItem } from "@/app/components/search/NavSearch";
import { useLabelSearchFilter } from "@/app/components/labels/useLabelSearchFilter";
import { useBoardSearch } from "./BoardSearchContext";

/**
 * Buscador del tablero (/boards/[id]): encuentra listas y tarjetas en tiempo real
 * y filtra por etiqueta. El filtro vive en LabelsContext porque también oculta
 * listas y tarjetas del tablero (ver labels/labelFilter.ts).
 * Al elegir un resultado hace scroll hasta él y lo resalta.
 */
export default function CardSearch() {
  const boardSearch = useBoardSearch();
  const lists = boardSearch?.lists;
  const filter = useLabelSearchFilter();

  const items = useMemo<SearchItem[]>(() => {
    if (!lists) return [];
    const result: SearchItem[] = [];
    for (const list of lists) {
      result.push({
        id: list.id,
        kind: "list",
        title: list.title,
        badge: `${list.cards.length} ${list.cards.length === 1 ? "tarjeta" : "tarjetas"}`,
        tags: list.labelIds,
      });
      for (const card of list.cards) {
        result.push({
          id: card.id,
          kind: "card",
          title: card.title,
          description: card.description,
          badge: list.title,
          done: card.done,
          tags: card.labelIds,
          // Igual que en el tablero: si la lista coincide, todas sus tarjetas también
          filterTags: [...card.labelIds, ...list.labelIds],
        });
      }
    }
    return result;
  }, [lists]);

  return (
    <NavSearch
      items={items}
      filter={filter}
      placeholder="Buscar listas y tarjetas…"
      ariaLabel="Buscar listas y tarjetas en este tablero"
      onSelect={(item) =>
        scrollAndFlash(
          item.kind === "list"
            ? `[data-list-id="${CSS.escape(item.id)}"]`
            : `[data-card-id="${CSS.escape(item.id)}"]`
        )
      }
    />
  );
}
