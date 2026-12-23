/*
 * Datos del servidor vs. lo que el usuario está haciendo en el tablero: nada de lo que llega
 * mientras hay una acción sin terminar debe deshacerla.
 */
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BoardSearchProvider } from "@/app/components/boards/BoardSearchContext";
import { BoardSyncProvider, useBoardSync } from "@/app/components/boards/BoardSyncContext";
import BoardWithDragDrop from "@/app/components/boards/BoardWithDragDrop";
import { REFRESH_DELAY_MS, type BoardSync } from "@/app/components/boards/boardSync";
import { LabelsProvider } from "@/app/components/labels/LabelsContext";
import { callsTo, impl, resetActions } from "./helpers/actions";

vi.mock("@/app/actions/labels", async () => (await import("./helpers/actions")).stubs.labels);
vi.mock("@/app/actions/cards", async () => (await import("./helpers/actions")).stubs.cards);
vi.mock("@/app/actions/lists", async () => (await import("./helpers/actions")).stubs.lists);
vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

type Card = { id: string; title: string; description: string | null; done: boolean; labelIds: string[] };
const lists = (title: string, done = false) => [
  {
    id: "L1",
    title: "Lista",
    labelIds: [],
    cards: [{ id: "c1", title, description: null, done, labelIds: [] } as Card],
  },
];

let sync: BoardSync;
let refresh: ReturnType<typeof vi.fn>;
function Probe() {
  const current = useBoardSync();
  useEffect(() => {
    sync = current;
  }, [current]);
  return null;
}
const page = (data: ReturnType<typeof lists>): ReactNode => (
  <BoardSyncProvider>
    <Probe />
    <BoardSearchProvider initialLists={data}>
      <LabelsProvider initialLabels={[]}>
        <BoardWithDragDrop board={{ id: "b1", title: "T", lists: data }} />
      </LabelsProvider>
    </BoardSearchProvider>
  </BoardSyncProvider>
);
function mount(data = lists("Original")) {
  const view = render(page(data));
  refresh = vi.fn();
  sync.attach(refresh);
  return { ...view, serverSends: (next: ReturnType<typeof lists>) => view.rerender(page(next)) };
}

const titles = () => [...document.querySelectorAll("[data-card-id]")].map((el) => el.querySelector(".font-medium")?.textContent);
const checkbox = () => screen.getByRole("checkbox");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => resetActions());

describe("datos nuevos del servidor", () => {
  it("sin actividad se aplican al momento", () => {
    const { serverSends } = mount();
    serverSends(lists("Cambiado por otro"));
    expect(titles()).toEqual(["Cambiado por otro"]);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("con una actividad en curso (arrastre) se ignoran y se vuelven a pedir al terminar", async () => {
    const { serverSends } = mount();
    const end = sync.begin(); // el usuario está arrastrando
    serverSends(lists("Cambiado por otro"));
    expect(titles()).toEqual(["Original"]);

    end();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    act(() => serverSends(lists("Cambiado por otro", false)));
    expect(titles()).toEqual(["Cambiado por otro"]);
  });

  it("datos idénticos no cambian nada ni piden nada", () => {
    const { serverSends } = mount();
    serverSends(lists("Original"));
    expect(titles()).toEqual(["Original"]);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("una acción optimista sin terminar no se deshace", () => {
  it("marcar una tarjeta como hecha: la respuesta antigua del servidor no la desmarca", async () => {
    let finish!: (value: { ok: true; data: undefined }) => void;
    impl.setCardDone = () => new Promise((resolve) => (finish = resolve as typeof finish));
    const { serverSends } = mount();

    fireEvent.click(checkbox());
    expect(checkbox().getAttribute("aria-checked")).toBe("true"); // optimista
    expect(sync.isBusy()).toBe(true); // la acción cuenta como actividad

    // Llega un refresco calculado ANTES de que la acción se guardara: done = false
    serverSends(lists("Original", false));
    expect(checkbox().getAttribute("aria-checked")).toBe("true");

    await act(async () => finish({ ok: true, data: undefined }));
    expect(sync.isBusy()).toBe(false);
    // Al terminar la acción se piden los datos otra vez, ahora con el cambio guardado
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    act(() => serverSends(lists("Original", true)));
    expect(checkbox().getAttribute("aria-checked")).toBe("true");
    expect(callsTo("setCardDone")).toEqual([["c1", true]]);
  });

  it("si la acción falla se deshace el cambio y manda el servidor", async () => {
    impl.setCardDone = async () => ({ ok: false, error: "boom" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    mount();
    fireEvent.click(checkbox());
    await waitFor(() => expect(checkbox().getAttribute("aria-checked")).toBe("false"));
    expect(sync.isBusy()).toBe(false);
  });

  it("datos pedidos mientras el usuario hacía algo y luego quedó libre se descartan y se repiten", async () => {
    const { serverSends } = mount();
    sync.markChanged();
    await wait(REFRESH_DELAY_MS + 50);
    expect(refresh).toHaveBeenCalledTimes(1); // pidió el refresco estando libre

    // Antes de que llegue la respuesta, el usuario hace y termina algo
    sync.begin()();
    serverSends(lists("Respuesta antigua"));
    expect(titles()).toEqual(["Original"]); // descartada

    sync.refreshSettled();
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });
});
