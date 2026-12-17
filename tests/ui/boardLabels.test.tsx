/*
 * Etiquetas de tarjetas y listas en /boards/[id]: mismo árbol que app/boards/[id]/page.tsx
 * con las Server Actions sustituidas por stubs (tests/ui/helpers/actions.ts).
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardSearchProvider } from "@/app/components/boards/BoardSearchContext";
import BoardWithDragDrop from "@/app/components/boards/BoardWithDragDrop";
import CardSearch from "@/app/components/boards/CardSearch";
import { LabelsProvider } from "@/app/components/labels/LabelsContext";
import type { LabelData } from "@/lib/labels";
import { callsTo, impl, resetActions } from "./helpers/actions";
import { chipTitles, dialog, filterGroup, openFilter, toggleFilter } from "./helpers/dom";

vi.mock("@/app/actions/labels", async () => (await import("./helpers/actions")).stubs.labels);
vi.mock("@/app/actions/cards", async () => (await import("./helpers/actions")).stubs.cards);
vi.mock("@/app/actions/lists", async () => (await import("./helpers/actions")).stubs.lists);
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

type Card = { id: string; title: string; description: string | null; done: boolean; labelIds: string[] };
type List = { id: string; title: string; labelIds: string[]; cards: Card[] };

const baseLabels = (): LabelData[] => [
  { id: "urg", name: "Urgente", color: "terracotta" },
  { id: "bug", name: "Bug", color: "amber" },
  { id: "ver", name: null, color: "pine" },
  { id: "fe", name: "Frontend", color: "lake" },
];
const card = (id: string, title: string, labelIds: string[] = []): Card => ({
  id,
  title,
  description: null,
  done: false,
  labelIds,
});
const baseLists = (): List[] => [
  {
    id: "L1",
    title: "Por hacer",
    labelIds: [],
    cards: [card("c1", "Arreglar login", ["urg"]), card("c2", "Escribir docs"), card("c3", "Pintar botón", ["ver"])],
  },
  { id: "L2", title: "Frontend", labelIds: ["fe"], cards: [card("c4", "Header"), card("c5", "Footer", ["bug"])] },
  { id: "L3", title: "Hecho", labelIds: [], cards: [card("c6", "Deploy")] },
];

const outerPointerDowns: EventTarget[] = [];
function Page({ boardId, labels, lists }: { boardId: string; labels: LabelData[]; lists: List[] }) {
  return (
    <div onPointerDown={(e) => outerPointerDowns.push(e.target)}>
      <BoardSearchProvider initialLists={lists}>
        <LabelsProvider key={boardId} initialLabels={labels}>
          <CardSearch />
          <BoardWithDragDrop board={{ id: boardId, title: "T", lists }} />
        </LabelsProvider>
      </BoardSearchProvider>
    </div>
  );
}
function mount(labels = baseLabels(), lists = baseLists(), boardId = "b1") {
  const r = render(<Page boardId={boardId} labels={labels} lists={lists} />);
  return {
    ...r,
    update: (l: LabelData[], ls: List[], id = boardId) => r.rerender(<Page boardId={id} labels={l} lists={ls} />),
  };
}

const cardEl = (id: string) => document.querySelector<HTMLElement>(`[data-card-id="${id}"]`);
const listEl = (id: string) => document.querySelector<HTMLElement>(`[data-list-id="${id}"]`);
/** Cabecera de la lista (sin sus tarjetas) */
const listHeader = (id: string) => listEl(id)!.querySelector("h3")!.parentElement as HTMLElement;
const visibleCards = () => [...document.querySelectorAll("[data-card-id]")].map((e) => e.getAttribute("data-card-id"));
const visibleLists = () => [...document.querySelectorAll("[data-list-id]")].map((e) => e.getAttribute("data-list-id"));
const SEARCH = "Buscar listas y tarjetas en este tablero";

async function openPicker(kind: "card" | "list", id: string) {
  const el = kind === "card" ? cardEl(id)! : listEl(id)!;
  const name = kind === "card" ? "Menú de opciones de la tarjeta" : "Menú de opciones de la lista";
  // La lista contiene los menús de sus tarjetas: el primero es el de la lista
  fireEvent.click(within(el).getAllByRole("button", { name })[0]);
  fireEvent.click(await screen.findByRole("menuitem", { name: "Etiquetas" }));
  return screen.findByRole("dialog");
}
const checkbox = (dlg: HTMLElement, name: string) => within(dlg).getByRole("checkbox", { name });

beforeEach(() => {
  resetActions();
  outerPointerDowns.length = 0;
});

describe("pintado", () => {
  it("muestra las etiquetas de tarjetas y listas", () => {
    mount();
    expect(chipTitles(cardEl("c1")!)).toContain("Urgente");
    expect(within(cardEl("c3")!).getByRole("img", { name: "Etiqueta Pino" })).toBeTruthy();
    expect(chipTitles(listHeader("L2"))).toContain("Frontend");
    expect(chipTitles(listHeader("L1"))).toEqual([]);
  });

  it("ignora asignaciones a etiquetas que ya no existen", () => {
    const lists = baseLists();
    lists[0].cards[0].labelIds = ["urg", "fantasma"];
    mount(baseLabels(), lists);
    expect(chipTitles(cardEl("c1")!).filter((t) => t !== "Marcar como hecha")).toEqual(["Urgente"]);
  });
});

describe("selector de etiquetas", () => {
  it("asigna al instante y llama a setCardLabel", async () => {
    mount();
    const dlg = await openPicker("card", "c2");
    expect(checkbox(dlg, "Bug").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(checkbox(dlg, "Bug"));
    expect(checkbox(dlg, "Bug").getAttribute("aria-checked")).toBe("true");
    expect(chipTitles(cardEl("c2")!)).toContain("Bug");
    await waitFor(() => expect(callsTo("setCardLabel")).toEqual([["c2", "bug", true]]));
  });

  it("deshace el cambio y muestra el error del servidor", async () => {
    mount();
    impl.setCardLabel = async () => ({ ok: false, error: "Etiqueta no encontrada" });
    const dlg = await openPicker("card", "c2");
    fireEvent.click(checkbox(dlg, "Bug"));
    expect((await within(dlg).findByRole("alert")).textContent).toMatch(/Etiqueta no encontrada/);
    expect(checkbox(dlg, "Bug").getAttribute("aria-checked")).toBe("false");
    expect(chipTitles(cardEl("c2")!)).not.toContain("Bug");
  });

  it("ante un error de red deshace el cambio con un mensaje genérico", async () => {
    mount();
    vi.spyOn(console, "error").mockImplementation(() => {});
    impl.setListLabel = async () => {
      throw new TypeError("Failed to fetch");
    };
    const dlg = await openPicker("list", "L1");
    fireEvent.click(checkbox(dlg, "Urgente"));
    expect((await within(dlg).findByRole("alert")).textContent).toBe("Error al actualizar las etiquetas");
    expect(checkbox(dlg, "Urgente").getAttribute("aria-checked")).toBe("false");
    expect(chipTitles(listHeader("L1"))).not.toContain("Urgente");
  });

  it("dos clics rápidos en la misma etiqueta acaban en un estado coherente", async () => {
    mount();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    impl.setCardLabel = async () => {
      await gate;
      return { ok: true, data: undefined };
    };
    const dlg = await openPicker("card", "c2");
    fireEvent.click(checkbox(dlg, "Bug"));
    fireEvent.click(checkbox(dlg, "Bug"));
    await act(async () => release());
    expect(checkbox(dlg, "Bug").getAttribute("aria-checked")).toBe("false");
    expect(callsTo("setCardLabel").map((a) => a[2])).toEqual([true, false]);
  });

  it("crea una etiqueta, se la asigna en la misma acción y aparece en el filtro", async () => {
    mount();
    impl.createLabel = async (_b, name, color) => ({
      ok: true,
      data: { id: "new", name: String(name).trim() || null, color },
    });
    const dlg = await openPicker("card", "c6");
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear una etiqueta nueva" }));
    fireEvent.change(within(dlg).getByLabelText("Nombre (opcional)"), { target: { value: "  Nueva  " } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Brezo" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear" }));
    await waitFor(() => checkbox(dialog()!, "Nueva"));
    expect(callsTo("createLabel")).toEqual([["b1", "  Nueva  ", "heather", { kind: "card", id: "c6" }]]);
    expect(checkbox(dialog()!, "Nueva").getAttribute("aria-checked")).toBe("true");
    expect(chipTitles(cardEl("c6")!)).toContain("Nueva");
    expect(callsTo("setCardLabel")).toEqual([]);
    fireEvent.click(within(dialog()!).getByRole("button", { name: "Cerrar" }));
    expect(within(openFilter(SEARCH)).getByRole("button", { name: "Nueva" })).toBeTruthy();
  });

  it("el color propuesto al crear es el de por defecto de la paleta", async () => {
    mount();
    const dlg = await openPicker("card", "c6");
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear una etiqueta nueva" }));
    expect(within(dlg).getByRole("button", { name: "Pino" }).getAttribute("aria-pressed")).toBe("true");
    expect(within(dlg).getAllByRole("button", { pressed: false }).length).toBeGreaterThanOrEqual(9);
  });

  it("si crear falla, muestra el error y no añade nada", async () => {
    mount();
    impl.createLabel = async () => ({ ok: false, error: "Un tablero no puede tener más de 50 etiquetas" });
    const dlg = await openPicker("card", "c6");
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear una etiqueta nueva" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Crear" }));
    expect((await within(dlg).findByRole("alert")).textContent).toMatch(/más de 50/);
    expect(within(openFilter(SEARCH)).getAllByRole("button")).toHaveLength(4);
  });

  it("edita una etiqueta y se actualiza en tarjetas y filtro", async () => {
    mount();
    const dlg = await openPicker("card", "c1");
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Urgente" }));
    const input = within(dlg).getByLabelText<HTMLInputElement>("Nombre (opcional)");
    expect(input.value).toBe("Urgente");
    fireEvent.change(input, { target: { value: "Crítico" } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Guardar" }));
    await waitFor(() => checkbox(dialog()!, "Crítico"));
    expect(callsTo("updateLabel")).toEqual([["urg", "Crítico", "terracotta"]]);
    expect(chipTitles(cardEl("c1")!)).toContain("Crítico");
  });

  it("quitar el nombre la convierte en etiqueta solo de color", async () => {
    mount();
    const dlg = await openPicker("card", "c1");
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Urgente" }));
    fireEvent.change(within(dlg).getByLabelText("Nombre (opcional)"), { target: { value: "   " } });
    fireEvent.click(within(dlg).getByRole("button", { name: "Guardar" }));
    await waitFor(() => checkbox(dialog()!, "Terracota"));
    expect(within(cardEl("c1")!).getByRole("img", { name: "Etiqueta Terracota" })).toBeTruthy();
  });

  it("borrar pide confirmación; cancelando no llama al servidor", async () => {
    mount();
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const dlg = await openPicker("card", "c1");
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Urgente" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Borrar" }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/tarjetas y listas/));
    expect(callsTo("deleteLabel")).toEqual([]);
  });

  it("Escape y clic fuera lo cierran", async () => {
    mount();
    await openPicker("card", "c1");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).toBeNull();
    await openPicker("card", "c1");
    fireEvent.click(dialog()!.parentElement!);
    expect(dialog()).toBeNull();
  });

  it("con 50 etiquetas desactiva Crear y aparece el buscador", async () => {
    const many: LabelData[] = Array.from({ length: 50 }, (_, i) => ({ id: `x${i}`, name: `E${i}`, color: "glacier" }));
    mount(many);
    const dlg = await openPicker("card", "c1");
    expect(within(dlg).getByRole<HTMLButtonElement>("button", { name: "Crear una etiqueta nueva" }).disabled).toBe(true);
    fireEvent.change(within(dlg).getByRole("searchbox", { name: "Buscar etiquetas" }), { target: { value: "E4" } });
    expect(within(dlg).getAllByRole("checkbox")).toHaveLength(11); // E4, E40..E49
  });

  it("en un tablero sin etiquetas lo indica y el buscador no muestra filtro", async () => {
    mount([]);
    fireEvent.focus(screen.getByRole("combobox", { name: SEARCH }));
    expect(filterGroup()).toBeNull();
    const dlg = await openPicker("card", "c1");
    expect(within(dlg).getByText(/aún no tiene etiquetas/)).toBeTruthy();
  });

  it("se cierra si la tarjeta desaparece del tablero", async () => {
    const r = mount();
    await openPicker("card", "c2");
    const lists = baseLists();
    lists[0].cards = lists[0].cards.filter((c) => c.id !== "c2");
    r.update(baseLabels(), lists);
    expect(dialog()).toBeNull();
  });

  it("REGRESIÓN: los pointerdown del selector no llegan a los handles de arrastre", async () => {
    mount();
    const dlg = await openPicker("list", "L1");
    outerPointerDowns.length = 0;
    fireEvent.pointerDown(checkbox(dlg, "Bug"));
    expect(outerPointerDowns).toEqual([]);
  });
});

describe("filtro por etiqueta", () => {
  it("oculta tarjetas y listas que no coinciden y se puede quitar", () => {
    mount();
    toggleFilter(SEARCH, "Urgente");
    expect(visibleLists()).toEqual(["L1"]);
    expect(visibleCards()).toEqual(["c1"]);
    expect(screen.getByText(/Mostrando solo listas y tarjetas/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Quitar filtro" }).at(-1)!);
    expect(visibleCards()).toEqual(["c1", "c2", "c3", "c4", "c5", "c6"]);
  });

  it("una lista con la etiqueta se muestra entera", () => {
    mount();
    toggleFilter(SEARCH, "Frontend");
    expect(visibleLists()).toEqual(["L2"]);
    expect(visibleCards()).toEqual(["c4", "c5"]);
  });

  it("varias etiquetas se combinan con O", () => {
    mount();
    toggleFilter(SEARCH, "Urgente");
    toggleFilter(SEARCH, "Bug");
    expect(visibleCards()).toEqual(["c1", "c5"]);
  });

  it("sin coincidencias muestra un estado vacío", () => {
    mount([...baseLabels(), { id: "nadie", name: "Nadie", color: "alpenglow" }]);
    toggleFilter(SEARCH, "Nadie");
    expect(visibleLists()).toEqual([]);
    expect(screen.getByText(/Ninguna lista ni tarjeta tiene las etiquetas seleccionadas/)).toBeTruthy();
  });

  it("el buscador sin texto lista solo lo que coincide", () => {
    mount();
    toggleFilter(SEARCH, "Frontend");
    const opts = screen.getAllByRole("option").map((o) => o.textContent ?? "");
    expect(opts).toHaveLength(3); // lista L2 + c4 + c5
    expect(opts.some((t) => t.includes("Header"))).toBe(true);
    expect(opts.some((t) => t.includes("Deploy"))).toBe(false);
  });

  it("texto y filtro se combinan", () => {
    mount();
    toggleFilter(SEARCH, "Frontend");
    fireEvent.change(screen.getByRole("combobox", { name: SEARCH }), { target: { value: "foot" } });
    const opts = screen.getAllByRole("option");
    expect(opts).toHaveLength(1);
    expect(opts[0].textContent).toContain("Footer");
  });

  it("el botón × limpia texto y filtro", () => {
    mount();
    toggleFilter(SEARCH, "Urgente");
    const input = screen.getByRole<HTMLInputElement>("combobox", { name: SEARCH });
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.click(screen.getByRole("button", { name: "Limpiar búsqueda" }));
    expect(input.value).toBe("");
    expect(visibleCards()).toHaveLength(6);
  });

  it("REGRESIÓN: quitar la etiqueta que filtra no cierra el selector", async () => {
    mount();
    toggleFilter(SEARCH, "Urgente");
    fireEvent.blur(screen.getByRole("combobox", { name: SEARCH }));
    const dlg = await openPicker("card", "c1");
    fireEvent.click(checkbox(dlg, "Urgente"));
    expect(cardEl("c1")).toBeNull();
    expect(dialog()).not.toBeNull();
    expect(checkbox(dialog()!, "Urgente").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(checkbox(dialog()!, "Urgente"));
    expect(cardEl("c1")).not.toBeNull();
  });

  it("borrar la etiqueta que filtra deja de filtrar", async () => {
    mount();
    vi.spyOn(window, "confirm").mockReturnValue(true);
    toggleFilter(SEARCH, "Urgente");
    fireEvent.blur(screen.getByRole("combobox", { name: SEARCH }));
    const dlg = await openPicker("card", "c1");
    fireEvent.click(within(dlg).getByRole("button", { name: "Editar etiqueta Urgente" }));
    fireEvent.click(within(dlg).getByRole("button", { name: "Borrar" }));
    await waitFor(() => expect(within(dialog()!).queryByRole("checkbox", { name: "Urgente" })).toBeNull());
    expect(visibleCards()).toHaveLength(6);
    expect(chipTitles(cardEl("c1")!)).not.toContain("Urgente");
  });

  it("cambiar de tablero reinicia el filtro", () => {
    const r = mount();
    toggleFilter(SEARCH, "Urgente");
    expect(visibleCards()).toHaveLength(1);
    r.update(baseLabels(), baseLists(), "b2");
    expect(visibleCards()).toHaveLength(6);
  });
});

describe("sincronización con el servidor", () => {
  it("los datos revalidados mandan sobre el estado local", () => {
    const r = mount();
    const labels = baseLabels().map((l) => (l.id === "urg" ? { ...l, name: "Renombrada" } : l));
    const lists = baseLists();
    lists[2].cards[0].labelIds = ["bug"];
    r.update(labels, lists);
    expect(chipTitles(cardEl("c1")!)).toContain("Renombrada");
    expect(chipTitles(cardEl("c6")!)).toContain("Bug");
  });
});
