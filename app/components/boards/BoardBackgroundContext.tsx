"use client";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { updateBoardBackground } from "@/app/actions/boards";
import { useRefreshOnLeave } from "./useRefreshOnLeave";

interface BoardBackgroundValue {
  backgrounds: string[];
  current: string | null;
  error: string;
  select: (background: string) => void;
}

const BoardBackgroundContext = createContext<BoardBackgroundValue | null>(null);

/** Fondo del tablero: lo comparten la imagen de la página y el selector de la barra lateral. */
export function BoardBackgroundProvider({
  boardId,
  backgrounds,
  initial,
  children,
}: {
  boardId: string;
  backgrounds: string[];
  initial: string | null;
  children: ReactNode;
}) {
  // null: todavía no se ha elegido ninguno en esta visita y manda el servidor
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const savedRef = useRef<string | null>(null);
  const lastOpRef = useRef(0);
  const trackChange = useRefreshOnLeave();
  const current = selected ?? initial;

  const select = async (background: string) => {
    if (background === current) return;
    const opId = ++lastOpRef.current;
    setSelected(background); // optimista
    setError("");

    try {
      const result = await trackChange(updateBoardBackground(boardId, background));
      if (!result.ok) throw new Error(result.error);
      savedRef.current = background;
    } catch (err) {
      console.error("Error al cambiar el fondo:", err);
      // Si ya se ha elegido otro, decide el resultado de esa elección
      if (lastOpRef.current !== opId) return;
      setSelected(savedRef.current); // último guardado
      setError("No se pudo cambiar el fondo");
    }
  };

  return (
    <BoardBackgroundContext.Provider value={{ backgrounds, current, error, select }}>
      {children}
    </BoardBackgroundContext.Provider>
  );
}

export function useBoardBackground() {
  const context = useContext(BoardBackgroundContext);
  if (!context) {
    throw new Error("useBoardBackground must be used within a BoardBackgroundProvider");
  }
  return context;
}
