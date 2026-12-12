"use client";
import { useMemo } from "react";
import NavSearch, { scrollAndFlash, type SearchItem } from "@/app/components/search/NavSearch";
import { useBoardSearch } from "./BoardSearchContext";

/**
 * Buscador del tablero (/boards/[id]): encuentra listas y tarjetas en tiempo real.
 * Al elegir un resultado hace scroll hasta él y lo resalta.
 */
export default function CardSearch() {
  const boardSearch = useBoardSearch();
  const lists = boardSearch?.lists;

  const items = useMemo<SearchItem[]>(() => {
    if (!lists) return [];
    const result: SearchItem[] = [];
    for (const list of lists) {
      result.push({
        id: list.id,
        kind: "list",
        title: list.title,
        badge: `${list.cards.length} ${list.cards.length === 1 ? "tarjeta" : "tarjetas"}`,
      });
      for (const card of list.cards) {
        result.push({
          id: card.id,
          kind: "card",
          title: card.title,
          description: card.description,
          badge: list.title,
          done: card.done,
        });
      }
    }
    return result;
  }, [lists]);

  return (
    <NavSearch
      items={items}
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
