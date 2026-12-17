/*
 * Etiquetas de tableros en /boards: mismo árbol que app/boards/page.tsx con las Server
 * Actions sustituidas por stubs.
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BoardsSearch from "@/app/components/boards/BoardsSearch";
import { BoardTilesProvider, type BoardTileData } from "@/app/components/boards/BoardTilesContext";
import SortableBoardsGrid from "@/app/components/boards/SortableBoardsGrid";
import { LabelsProvider } from "@/app/components/labels/LabelsContext";
import type { LabelData } from "@/lib/labels";
import { callsTo, impl, resetActions } from "./helpers/actions";
import { chipTitles, dialog, openFilter, toggleFilter } from "./helpers/dom";

vi.mock("@/app/actions/userLabels", async () => (await import("./helpers/actions")).stubs.userLabels);
vi.mock("@/app/actions/boards", async () => (await import("./helpers/actions")).stubs.boards);
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);
// next/link y next/image necesitan el runtime de Next: en los tests basta con <a> e <img>
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: ComponentProps<"a">) => (
    <a href={href} {...rest} onClick={(e) => e.preventDefault()}>
      {children}
    </a>
  ),
}));
vi.mock("next/image", () => ({
  // `fill` y `quality` son props de next/image que <img> no acepta
  default: (props: ComponentProps<"img"> & { fill?: boolean; quality?: number }) => {
    const rest: Record<string, unknown> = { ...props };
    delete rest.fill;
    delete rest.quality;
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    return <img {...rest} />;
  },
}));

const baseLabels = (): LabelData[] => [
  { id: "work", name: "Trabajo", color: "lake" },
  { id: "home", name: "Casa", color: "meadow" },
  { id: "plain", name: null, color: "sand" },
];
const tile = (id: string, title: string, labelIds: string[] = []): BoardTileData => ({
  id,
  title,
  createdLabel: "1/1/2026",
  bg: null,
  labelIds,
});
const baseBoards = () => [
  tile("b1", "Proyecto web", ["work"]),
  tile("b2", "Mudanza", ["home", "plain"]),
  tile("b3", "Ideas"),
  tile("b4", "Sprint 12", ["work"]),
];

function Page({ labels, boards }: { labels: LabelData[]; boards: BoardTileData[] }) {
  return (
    <LabelsProvider initialLabels={labels}>
      <BoardTilesProvider initialBoards={boards}>
        <BoardsSearch />
        <SortableBoardsGrid />
      </BoardTilesProvider>
    </LabelsProvider>
  );
}
function mount(labels = baseLabels(), boards = baseBoards()) {
  const r = render(<Page labels={labels} boards={boards} />);
  return { ...r, update: (l: LabelData[], b: BoardTileData[]) => r.rerender(<Page labels={l} boards={b} />) };
}

const SEARCH = "Buscar tableros";
const tileEl = (id: string) => document.querySelector<HTMLElement>(`a[href="/boards/${id}"]`);
const visibleBoards = () =>
  [...document.querySelectorAll<HTMLAnchorElement>('a[href^="/boards/"]')].map((a) => a.getAttribute("href")!.slice(8));

async function openPicker(boardId: string) {
  fireEvent.click(within(tileEl(boardId)!).getByRole("button", { name: "Menú de opciones del tablero" }));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Etiquetas" }));
  return screen.findByRole("dialog", { name: "Etiquetas del tablero" });
}
const checkbox = (dlg: HTMLElement, name: string) => within(dlg).getByRole("checkbox", { name });

beforeEach(() => resetActions());

describe("tableros con etiquetas", () => {
  it("cada tablero muestra sus etiquetas", () => {
    mount();
    expect(chipTitles(tileEl("b1")!)).toContain("Trabajo");
    expect(chipTitles(tileEl("b2")!)).toEqual(expect.arrayContaining(["Casa", "Arena"]));
    // la etiqueta sin nombre se pinta como barra de color accesible
    expect(within(tileEl("b2")!).getByRole("img", { name: "Etiqueta Arena" })).toBeTruthy();
    expect(chipTitles(tileEl("b3")!).filter((t) => t !== null)).toEqual([]);
  });

  it("el menú del tablero abre el selector y asignar llama a setBoardLabel", async () => {
    mount();
    const dlg = await openPicker("b3");
    fireEvent.click(checkbox(dlg, "Casa"));
    expect(chipTitles(tileEl("b3")!)).toContain("Casa");
    await waitFor(() => expect(callsTo("setBoardLabel")).toEqual([["b3", "home", true]]));
  });

  it("quitar una etiqueta y error del servidor: vuelve a como estaba", async () => {
    mount();
    impl.setBoardLabel = async () => ({ ok: false, error: "Tablero no encontrado" });
    const dlg = await openPicker("b1");
    fireEvent.click(checkbox(dlg, "Trabajo"));
    expect((await within(dlg).findByRole("alert")).textContent).toBe("Tablero no encontrado");
    expect(checkbox(dlg, "Trabajo").getAttribute("aria-checked")).toBe("true");
    expect(chipTitles(tileEl("b1")!)).toContain("Trabajo");
  });

  it("crear desde un tablero usa createUserLabel con ese tablero y la asigna", async () => {
    mount();
    impl.createUserLabel = async (name, color) => ({ ok: true, data: { id: "new", name, color } });
    const dlg = await openPicker("b3");
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear una etiqueta nueva" }));
    fireEvent.change(within(dlg).getByLabelText("Nombre (opcional)"), { target: { value: "Personal" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Glaciar" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear" }));
    await waitFor(() => checkbox(dialog()!, "Personal"));
    expect(callsTo("createUserLabel")).toEqual([["Personal", "glacier", "b3"]]);
    expect(chipTitles(tileEl("b3")!)).toContain("Personal");
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Cerrar" }));
    expect(within(openFilter(SEARCH)).getByRole("button", { name: "Personal" })).toBeTruthy();
  });

  it("editar y borrar usan las acciones de etiquetas de usuario", async () => {
    mount();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    let dlg = await openPicker("b1");
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Trabajo" }));
    fireEvent.change(within(dlg).getByLabelText("Nombre (opcional)"), { target: { value: "Oficina" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Guardar" }));
    await waitFor(() => checkbox(dialog()!, "Oficina"));
    expect(callsTo("updateUserLabel")).toEqual([["work", "Oficina", "lake"]]);
    expect(chipTitles(tileEl("b4")!)).toContain("Oficina");

    dlg = dialog()!;
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Oficina" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Borrar" }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/todos tus tableros/));
    await waitFor(() => expect(within(dialog()!).queryByRole("checkbox", { name: "Oficina" })).toBeNull());
    expect(callsTo("deleteUserLabel")).toEqual([["work"]]);
    expect(chipTitles(tileEl("b1")!)).not.toContain("Oficina");
  });

  it("sin etiquetas el selector lo indica", async () => {
    mount([]);
    const dlg = await openPicker("b1");
    expect(within(dlg).getByText("Aún no tienes etiquetas para tus tableros.")).toBeTruthy();
  });

  it("se cierra si el tablero desaparece (borrado y revalidado)", async () => {
    const r = mount();
    await openPicker("b2");
    r.update(baseLabels(), baseBoards().filter((b) => b.id !== "b2"));
    expect(dialog()).toBeNull();
  });

  it("los datos revalidados del servidor mandan sobre el estado local", () => {
    const r = mount();
    const boards = baseBoards();
    boards[2].labelIds = ["work"];
    r.update(baseLabels().map((l) => (l.id === "work" ? { ...l, name: "Curro" } : l)), boards);
    expect(chipTitles(tileEl("b3")!)).toContain("Curro");
  });
});

describe("filtro de tableros", () => {
  it("oculta los tableros sin las etiquetas elegidas (O entre etiquetas)", () => {
    mount();
    toggleFilter(SEARCH, "Trabajo");
    expect(visibleBoards()).toEqual(["b1", "b4"]);
    expect(screen.getByText("Mostrando solo tableros con las etiquetas seleccionadas.")).toBeTruthy();
    toggleFilter(SEARCH, "Casa");
    expect(visibleBoards()).toEqual(["b1", "b2", "b4"]);
  });

  it("estado vacío y Quitar filtro", () => {
    mount([...baseLabels(), { id: "none", name: "Nada", color: "heather" }]);
    toggleFilter(SEARCH, "Nada");
    expect(visibleBoards()).toEqual([]);
    expect(screen.getByText("Ningún tablero tiene las etiquetas seleccionadas.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Quitar filtro" }).at(-1)!);
    expect(visibleBoards()).toEqual(["b1", "b2", "b3", "b4"]);
  });

  it("el buscador muestra solo los tableros filtrados y abre el elegido", () => {
    mount();
    toggleFilter(SEARCH, "Trabajo");
    const opts = screen.getAllByRole("option");
    expect(opts.map((o) => o.textContent)).toEqual([
      expect.stringContaining("Proyecto web"),
      expect.stringContaining("Sprint 12"),
    ]);
    fireEvent.click(opts[1]);
    expect(callsTo("router.push")).toEqual([["/boards/b4"]]);
  });

  it("quitar la etiqueta que filtra no cierra el selector", async () => {
    mount();
    toggleFilter(SEARCH, "Trabajo");
    fireEvent.blur(screen.getByRole("combobox", { name: SEARCH }));
    const dlg = await openPicker("b1");
    fireEvent.click(checkbox(dlg, "Trabajo"));
    expect(tileEl("b1")).toBeNull();
    expect(dialog()).not.toBeNull();
  });
});
