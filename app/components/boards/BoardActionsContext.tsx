"use client";
import { createContext, useContext } from "react";

/**
 * Acciones optimistas sobre el estado local del tablero (BoardWithDragDrop).
 * Permite que tarjetas y listas actualicen la UI al instante sin esperar a los datos del servidor.
 */
export interface BoardActions {
  setCardDone: (cardId: string, done: boolean) => void;
  removeCard: (cardId: string) => void;
  removeList: (listId: string) => void;
}

export const BoardActionsContext = createContext<BoardActions | null>(null);

export function useBoardActions() {
  return useContext(BoardActionsContext);
}
