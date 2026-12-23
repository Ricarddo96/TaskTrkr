"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { BoardSync } from "./boardSync";

/** Sin proveedor (otras páginas, tests) no hay nada que coordinar: nunca está ocupado. */
const inert = new BoardSync();
const BoardSyncContext = createContext<BoardSync>(inert);

/** Un coordinador por tablero abierto; montarlo con `key` del tablero. */
export function BoardSyncProvider({ children }: { children: ReactNode }) {
  const [sync] = useState(() => new BoardSync());
  return <BoardSyncContext.Provider value={sync}>{children}</BoardSyncContext.Provider>;
}

export function useBoardSync() {
  return useContext(BoardSyncContext);
}

/** Marca actividad local mientras `active` sea true (p. ej. una animación de salida). */
export function useBoardActivity(active: boolean) {
  const sync = useBoardSync();
  useEffect(() => {
    if (!active) return;
    return sync.begin();
  }, [active, sync]);
}
