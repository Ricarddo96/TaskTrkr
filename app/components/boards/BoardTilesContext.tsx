"use client";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  createUserLabel,
  deleteUserLabel,
  setBoardLabel,
  updateUserLabel,
} from "@/app/actions/userLabels";
import LabelPicker, { type LabelPickerActions } from "@/app/components/labels/LabelPicker";
import { LABEL_LIMITS } from "@/lib/labels";
import { useRefreshOnLeave } from "./useRefreshOnLeave";

export interface BoardTileData {
  id: string;
  title: string;
  /** Fecha ya formateada en el servidor (evita diferencias de hidratación) */
  createdLabel: string;
  bg: string | null;
  /** Etiquetas de usuario asignadas, en orden de asignación */
  labelIds: string[];
}

interface BoardTilesContextValue {
  boards: BoardTileData[];
  setBoards: Dispatch<SetStateAction<BoardTileData[]>>;
  toggleBoardLabel: (boardId: string, labelId: string, assigned: boolean) => void;
  /** Abre el selector de etiquetas de un tablero (lo pinta este provider, no la tarjeta) */
  openLabelPicker: (boardId: string) => void;
}

const BoardTilesContext = createContext<BoardTilesContextValue | null>(null);

/**
 * Estado "vivo" de los tableros de /boards (orden y etiquetas, con cambios optimistas),
 * compartido por la grid, el buscador del Navbar y el selector de etiquetas.
 */
export function BoardTilesProvider({
  initialBoards,
  children,
}: {
  initialBoards: BoardTileData[];
  children: ReactNode;
}) {
  const [boards, setBoards] = useState(initialBoards);
  const [pickerBoardId, setPickerBoardId] = useState<string | null>(null);
  // Estable: el selector la usa como dependencia de su listener de Escape
  const closePicker = useCallback(() => setPickerBoardId(null), []);
  // Si el servidor manda datos nuevos (crear / editar / borrar), mandan sobre el estado local
  const [prevInitial, setPrevInitial] = useState(initialBoards);
  if (prevInitial !== initialBoards) {
    setPrevInitial(initialBoards);
    setBoards(initialBoards);
  }

  const toggleBoardLabel = useCallback(
    (boardId: string, labelId: string, assigned: boolean) =>
      setBoards((prev) =>
        prev.map((b) => {
          if (b.id !== boardId || b.labelIds.includes(labelId) === assigned) return b;
          return {
            ...b,
            labelIds: assigned ? [...b.labelIds, labelId] : b.labelIds.filter((id) => id !== labelId),
          };
        })
      ),
    []
  );

  const value = useMemo<BoardTilesContextValue>(
    () => ({ boards, setBoards, toggleBoardLabel, openLabelPicker: setPickerBoardId }),
    [boards, toggleBoardLabel]
  );

  // Si el tablero desaparece (borrado) con el selector abierto, no se pinta
  const pickerBoard = pickerBoardId ? boards.find((b) => b.id === pickerBoardId) : undefined;

  return (
    <BoardTilesContext.Provider value={value}>
      {children}
      {pickerBoard && (
        <BoardLabelPicker
          board={pickerBoard}
          toggleBoardLabel={toggleBoardLabel}
          onClose={closePicker}
        />
      )}
    </BoardTilesContext.Provider>
  );
}

function BoardLabelPicker({
  board,
  toggleBoardLabel,
  onClose,
}: {
  board: BoardTileData;
  toggleBoardLabel: BoardTilesContextValue["toggleBoardLabel"];
  onClose: () => void;
}) {
  // setBoardLabel no revalida: al salir de /boards se descarta la caché del router
  const trackChange = useRefreshOnLeave();
  const boardId = board.id;

  const actions = useMemo<LabelPickerActions>(
    () => ({
      toggleLocal: (labelId, assigned) => toggleBoardLabel(boardId, labelId, assigned),
      persist: (labelId, assigned) => trackChange(setBoardLabel(boardId, labelId, assigned)),
      create: (name, color) => createUserLabel(name, color, boardId),
      update: updateUserLabel,
      remove: deleteUserLabel,
    }),
    [boardId, toggleBoardLabel, trackChange]
  );

  return (
    <LabelPicker
      assignedIds={board.labelIds}
      actions={actions}
      texts={{
        title: "Etiquetas del tablero",
        empty: "Aún no tienes etiquetas para tus tableros.",
        confirmDelete: "¿Borrar esta etiqueta? Se quitará de todos tus tableros.",
      }}
      limit={LABEL_LIMITS.perUser}
      onClose={onClose}
    />
  );
}

export function useBoardTiles() {
  return useContext(BoardTilesContext);
}
