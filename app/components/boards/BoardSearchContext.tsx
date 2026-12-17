"use client";
import { createContext, useContext, useState, type ReactNode } from "react";

export interface SearchableList {
  id: string;
  title: string;
  labelIds: string[];
  cards: Array<{
    id: string;
    title: string;
    description: string | null;
    done: boolean;
    labelIds: string[];
  }>;
}

interface BoardSearchContextValue {
  lists: SearchableList[];
  setLists: (lists: SearchableList[]) => void;
}

const BoardSearchContext = createContext<BoardSearchContextValue | null>(null);

/**
 * Comparte el estado "vivo" del tablero (incluidas las actualizaciones optimistas de
 * BoardWithDragDrop) con componentes que viven fuera de él, como el buscador del Navbar.
 */
export function BoardSearchProvider({
  initialLists,
  children,
}: {
  initialLists: SearchableList[];
  children: ReactNode;
}) {
  const [lists, setLists] = useState(initialLists);
  return (
    <BoardSearchContext.Provider value={{ lists, setLists }}>
      {children}
    </BoardSearchContext.Provider>
  );
}

export function useBoardSearch() {
  return useContext(BoardSearchContext);
}
