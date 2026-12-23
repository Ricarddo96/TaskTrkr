/*
 * Rol en /boards/[id]: un viewer ve el tablero pero no tiene controles de edición.
 * Mismo árbol que la página, con las Server Actions sustituidas por stubs.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardRoleProvider, type BoardRole } from "@/app/components/boards/BoardRoleContext";
import { BoardSearchProvider } from "@/app/components/boards/BoardSearchContext";
import BoardWithDragDrop from "@/app/components/boards/BoardWithDragDrop";
import { LabelsProvider } from "@/app/components/labels/LabelsContext";
import { callsTo, resetActions } from "./helpers/actions";

vi.mock("@/app/actions/labels", async () => (await import("./helpers/actions")).stubs.labels);
vi.mock("@/app/actions/cards", async () => (await import("./helpers/actions")).stubs.cards);
vi.mock("@/app/actions/lists", async () => (await import("./helpers/actions")).stubs.lists);
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

const lists = [
  {
    id: "L1",
    title: "Por hacer",
    labelIds: [],
    cards: [{ id: "c1", title: "Arreglar login", description: null, done: false, labelIds: [] }],
  },
];

function mount(role?: BoardRole) {
  const board = <BoardWithDragDrop board={{ id: "b1", title: "T", lists }} />;
  return render(
    <BoardSearchProvider initialLists={lists}>
      <LabelsProvider initialLabels={[]}>
        {role ? <BoardRoleProvider role={role}>{board}</BoardRoleProvider> : board}
      </LabelsProvider>
    </BoardSearchProvider>
  );
}

const card = () => document.querySelector<HTMLElement>('[data-card-id="c1"]')!;
const checkbox = () => screen.getByRole("checkbox");
const menus = () => screen.queryAllByRole("button", { name: /Menú de opciones/ });
const addCard = () => screen.queryByText("Añadir nueva tarjeta");

beforeEach(resetActions);

describe.each<BoardRole | undefined>(["owner", "editor", undefined])("rol %s", (role) => {
  it("tiene los controles de edición", () => {
    mount(role);
    expect(menus()).toHaveLength(2); // lista y tarjeta
    expect(addCard()).not.toBeNull();
    expect((checkbox() as HTMLButtonElement).disabled).toBe(false);
    expect(card().getAttribute("aria-disabled")).toBe("false");
  });

  it("marcar una tarjeta como hecha llama a la acción", () => {
    mount(role);
    fireEvent.click(checkbox());
    expect(callsTo("setCardDone")).toEqual([["c1", true]]);
  });
});

describe("rol viewer", () => {
  it("ve las listas y tarjetas pero ningún control de edición", () => {
    mount("viewer");
    expect(screen.queryByText("Por hacer")).not.toBeNull();
    expect(screen.queryByText("Arreglar login")).not.toBeNull();
    expect(menus()).toHaveLength(0);
    expect(addCard()).toBeNull();
    expect(screen.queryByText("Archivar")).toBeNull();
  });

  it("no puede marcar una tarjeta ni arrastrar", () => {
    mount("viewer");
    expect((checkbox() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(checkbox());
    expect(callsTo("setCardDone")).toEqual([]);
    // dnd-kit lo marca como deshabilitado y no hay listeners de puntero
    expect(card().getAttribute("aria-disabled")).toBe("true");
    fireEvent.pointerDown(card(), { button: 0, clientX: 1, clientY: 1, isPrimary: true });
    fireEvent.pointerMove(document, { clientX: 50, clientY: 50, isPrimary: true });
    expect(document.querySelector('[data-dragging="true"]')).toBeNull();
  });
});
