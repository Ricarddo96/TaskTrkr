"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";

export type BoardRole = "owner" | "editor" | "viewer";

interface BoardRoleValue {
  role: BoardRole;
  /** owner y editor pueden cambiar el contenido; viewer solo lo ve */
  canEdit: boolean;
}

// Sin proveedor se asume propietario: solo afecta a lo que se pinta. La seguridad la
// garantizan las Server Actions (lib/ownership.ts), nunca esta interfaz.
const BoardRoleContext = createContext<BoardRoleValue>({ role: "owner", canEdit: true });

/** Rol del usuario en el tablero que se está viendo (lo calcula el servidor). */
export function BoardRoleProvider({ role, children }: { role: BoardRole; children: ReactNode }) {
  const value = useMemo(() => ({ role, canEdit: role !== "viewer" }), [role]);
  return <BoardRoleContext.Provider value={value}>{children}</BoardRoleContext.Provider>;
}

export function useBoardRole() {
  return useContext(BoardRoleContext);
}
