"use client";
import { createContext, useContext } from "react";
import type { LabelTarget } from "@/lib/labels";

/**
 * Acciones optimistas sobre el estado local del tablero (BoardWithDragDrop).
 * Permite que tarjetas y listas actualicen la UI al instante sin esperar a los datos del servidor.
 */
export interface BoardActions {
  setCardDone: (cardId: string, done: boolean) => void;
  /** Pone o quita una etiqueta (idempotente: el rollback es la llamada contraria) */
  toggleCardLabel: (cardId: string, labelId: string, assigned: boolean) => void;
  toggleListLabel: (listId: string, labelId: string, assigned: boolean) => void;
  removeCard: (cardId: string) => void;
  removeList: (listId: string) => void;
  /**
   * Abre el selector de etiquetas. Lo pinta el tablero, no la tarjeta/lista: si el filtro
   * la oculta mientras se edita, el selector sigue abierto.
   */
  openLabelPicker: (target: LabelTarget) => void;
}

export const BoardActionsContext = createContext<BoardActions | null>(null);

export function useBoardActions() {
  return useContext(BoardActionsContext);
}
