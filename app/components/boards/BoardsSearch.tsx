"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import NavSearch, { type SearchItem } from "@/app/components/search/NavSearch";

/** Buscador de la página /boards: encuentra tableros en tiempo real y abre el elegido. */
export default function BoardsSearch({
  boards,
}: {
  boards: Array<{ id: string; title: string; createdLabel: string }>;
}) {
  const router = useRouter();

  const items = useMemo<SearchItem[]>(
    () => boards.map((b) => ({ id: b.id, kind: "board", title: b.title, badge: b.createdLabel })),
    [boards]
  );

  return (
    <NavSearch
      items={items}
      placeholder="Buscar tableros…"
      ariaLabel="Buscar tableros"
      onSelect={(item) => router.push(`/boards/${item.id}`)}
    />
  );
}
