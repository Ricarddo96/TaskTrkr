import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoardSync, REFRESH_DELAY_MS } from "@/app/components/boards/boardSync";

let sync: BoardSync;
let refresh: ReturnType<typeof vi.fn>;
const tick = (ms = REFRESH_DELAY_MS) => vi.advanceTimersByTime(ms);

beforeEach(() => {
  vi.useFakeTimers();
  sync = new BoardSync();
  refresh = vi.fn();
  sync.attach(refresh);
});
afterEach(() => vi.useRealTimers());

describe("agrupar avisos", () => {
  it("pide el refresco pasado el retardo, no antes", () => {
    sync.markChanged();
    tick(REFRESH_DELAY_MS - 1);
    expect(refresh).not.toHaveBeenCalled();
    tick(1);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("una ráfaga de avisos hace un solo refresco", () => {
    for (let i = 0; i < 5; i++) {
      sync.markChanged();
      tick(100); // más rápido que el retardo: cada aviso lo reinicia
    }
    expect(refresh).not.toHaveBeenCalled();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sin nadie conectado no hace nada ni falla", () => {
    const lonely = new BoardSync();
    lonely.markChanged();
    expect(() => tick()).not.toThrow();
  });

  it("desconectar cancela lo pendiente", () => {
    const detach = sync.attach(refresh);
    sync.markChanged();
    detach();
    tick();
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("actividad local", () => {
  it("no pide el refresco mientras el usuario está ocupado, y lo pide al quedar libre", () => {
    const end = sync.begin();
    sync.markChanged();
    tick(5000);
    expect(refresh).not.toHaveBeenCalled();
    end();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("espera a que terminen todas las actividades", () => {
    const [a, b] = [sync.begin(), sync.begin()];
    sync.markChanged();
    a();
    tick(5000);
    expect(refresh).not.toHaveBeenCalled();
    b();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("terminar una actividad dos veces no la descuenta dos veces", () => {
    const [a] = [sync.begin(), sync.begin()];
    a();
    a();
    expect(sync.isBusy()).toBe(true);
  });

  it("track: ocupado mientras la promesa está pendiente, también si falla", async () => {
    let resolve!: (v: number) => void;
    const ok = sync.track(new Promise<number>((r) => (resolve = r)));
    expect(sync.isBusy()).toBe(true);
    resolve(1);
    expect(await ok).toBe(1);
    expect(sync.isBusy()).toBe(false);

    await expect(sync.track(Promise.reject(new Error("boom")))).rejects.toThrow("boom");
    expect(sync.isBusy()).toBe(false);
  });
});

describe("un refresco a la vez", () => {
  it("un aviso durante un refresco espera a que termine", () => {
    sync.markChanged();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);

    sync.markChanged();
    tick(5000);
    expect(refresh).toHaveBeenCalledTimes(1); // el primero sigue en curso

    sync.refreshSettled();
    tick();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("si no llegó ningún aviso más, terminar no pide otro", () => {
    sync.markChanged();
    tick();
    sync.refreshSettled();
    tick(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("un refresco que nunca avisa de que terminó no bloquea para siempre", () => {
    sync.markChanged();
    tick();
    sync.markChanged();
    tick(14_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    sync.markChanged();
    tick(2000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("refreshSettled sin refresco en curso se ignora", () => {
    sync.refreshSettled();
    tick(5000);
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("datos del servidor obsoletos", () => {
  it("sin actividad se aceptan, con o sin refresco pedido", () => {
    expect(sync.acceptServerData()).toBe(true);
    sync.markChanged();
    tick();
    expect(sync.acceptServerData()).toBe(true);
  });

  it("con actividad en curso se rechazan y se vuelven a pedir al quedar libre", () => {
    const end = sync.begin();
    expect(sync.acceptServerData()).toBe(false);
    tick(5000);
    expect(refresh).not.toHaveBeenCalled();
    end();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("si la actividad empezó DESPUÉS de pedir los datos, esos datos no valen", () => {
    sync.markChanged();
    tick(); // se pide el refresco
    const end = sync.begin(); // el usuario arrastra mientras llega la respuesta
    end(); // y suelta: la respuesta se calculó antes de su cambio
    expect(sync.acceptServerData()).toBe(false);
    sync.refreshSettled();
    tick();
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("los datos pedidos sin actividad por medio sí valen", () => {
    sync.markChanged();
    tick();
    expect(sync.acceptServerData()).toBe(true);
    sync.refreshSettled();
    tick(5000);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("los datos de una revalidación propia que llegan con el usuario ocupado también se repiten", () => {
    const end = sync.begin();
    expect(sync.acceptServerData()).toBe(false);
    end();
    tick();
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(sync.acceptServerData()).toBe(true);
  });
});
