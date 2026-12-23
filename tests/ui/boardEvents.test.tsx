/*
 * useBoardEvents: refresca la página con los cambios de otros usuarios (EventSource falso).
 */
import { render, waitFor } from "@testing-library/react";
import { useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import BoardEvents from "@/app/components/boards/BoardEvents";
import { BoardSyncProvider, useBoardSync } from "@/app/components/boards/BoardSyncContext";
import type { BoardSync } from "@/app/components/boards/boardSync";
import { REFRESH_DELAY_MS } from "@/app/components/boards/useBoardEvents";
import { callsTo, resetActions } from "./helpers/actions";

vi.mock("next/navigation", async () => (await import("./helpers/actions")).navigationModule);

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  closed = false;
  listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();
  constructor(public url: string) {
    FakeEventSource.instances.push(this);
  }
  addEventListener(type: string, listener: (event: MessageEvent<string>) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  close() {
    this.closed = true;
  }
  emit(type: string, data: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ data } as MessageEvent<string>);
  }
}
const source = () => FakeEventSource.instances.at(-1)!;
const board = (actorId: string, type = "cards") => JSON.stringify({ type, actorId });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const refreshes = () => callsTo("router.refresh").length;

beforeEach(() => {
  resetActions();
  FakeEventSource.instances = [];
  vi.stubGlobal("EventSource", FakeEventSource);
});
afterEach(() => vi.unstubAllGlobals());

let sync: BoardSync;
function Probe() {
  const current = useBoardSync();
  useEffect(() => {
    sync = current;
  }, [current]);
  return null;
}
const wrap = (children: ReactNode) => (
  <BoardSyncProvider>
    <Probe />
    {children}
  </BoardSyncProvider>
);
const mount = (props = { boardId: "b1", currentUserId: "yo", after: 7 }) =>
  render(wrap(<BoardEvents {...props} />));

describe("useBoardEvents", () => {
  it("abre una conexión al tablero desde el último evento que vio la página", () => {
    mount();
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(source().url).toBe("/api/boards/b1/events?after=7");
  });

  it("un cambio de otro usuario refresca la página", async () => {
    mount();
    source().emit("board", board("otro"));
    expect(refreshes()).toBe(0); // no es inmediato: se agrupan los avisos seguidos
    await waitFor(() => expect(refreshes()).toBe(1));
  });

  it("los cambios propios se ignoran", async () => {
    mount();
    source().emit("board", board("yo"));
    await wait(REFRESH_DELAY_MS + 100);
    expect(refreshes()).toBe(0);
  });

  it("una ráfaga de eventos hace un solo refresco", async () => {
    mount();
    for (let i = 0; i < 5; i++) source().emit("board", board("otro", i % 2 ? "lists" : "cards"));
    await wait(REFRESH_DELAY_MS + 150);
    expect(refreshes()).toBe(1);
  });

  it("un evento propio dentro de una ráfaga ajena no cancela el refresco", async () => {
    mount();
    source().emit("board", board("otro"));
    source().emit("board", board("yo"));
    await waitFor(() => expect(refreshes()).toBe(1));
  });

  it("'revoked' (perdió el acceso) también refresca, para que la página dé 'no encontrado'", async () => {
    mount();
    source().emit("revoked", "{}");
    await waitFor(() => expect(refreshes()).toBe(1));
  });

  it("ignora los mensajes mal formados", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    mount();
    source().emit("board", "esto no es json");
    await wait(REFRESH_DELAY_MS + 100);
    expect(refreshes()).toBe(0);
    expect(log).toHaveBeenCalled();
  });

  it("no refresca mientras el usuario está ocupado (p. ej. arrastrando) y lo hace al terminar", async () => {
    mount();
    const end = sync.begin();
    source().emit("board", board("otro"));
    await wait(REFRESH_DELAY_MS + 150);
    expect(refreshes()).toBe(0);
    end();
    await waitFor(() => expect(refreshes()).toBe(1));
  });

  it("al desmontar cierra la conexión y cancela el refresco pendiente", async () => {
    const { unmount } = mount();
    const es = source();
    es.emit("board", board("otro"));
    unmount();
    expect(es.closed).toBe(true);
    await wait(REFRESH_DELAY_MS + 100);
    expect(refreshes()).toBe(0);
  });

  it("al cambiar de tablero cierra la conexión anterior y abre otra", () => {
    const { rerender } = mount();
    const first = source();
    rerender(wrap(<BoardEvents boardId="b2" currentUserId="yo" after={0} />));
    expect(first.closed).toBe(true);
    expect(FakeEventSource.instances).toHaveLength(2);
    expect(source().url).toBe("/api/boards/b2/events?after=0");
  });

  it("un refresco de la página (nuevo `after`) no reabre la conexión", () => {
    const { rerender } = mount();
    rerender(wrap(<BoardEvents boardId="b1" currentUserId="yo" after={12} />));
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(source().closed).toBe(false);
  });
});
