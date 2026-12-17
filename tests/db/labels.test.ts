/*
 * Etiquetas de tablero (tarjetas y listas): Server Actions reales contra la BD.
 * `npm run test:db`
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as cards from "@/app/actions/cards";
import * as labels from "@/app/actions/labels";
import * as lists from "@/app/actions/lists";
import { LABEL_LIMITS } from "@/lib/labels";
import {
  createTestUsers,
  expectError,
  expectOk,
  fixtures,
  prisma,
  revalidated,
  signInAs,
} from "./helpers";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

type Ctx = Awaited<ReturnType<typeof setup>>;
async function setup() {
  const { users, cleanup } = await createTestUsers(2);
  const [userA, userB] = users;
  const board = await fixtures.board(userA.id);
  const board2 = await fixtures.board(userA.id, "B2");
  const boardB = await fixtures.board(userB.id, "ajeno");
  const list = await fixtures.list(board.id, 0);
  const list2 = await fixtures.list(board.id, 1);
  const listOther = await fixtures.list(board2.id);
  const listB = await fixtures.list(boardB.id);
  const card = await fixtures.card(list.id, 0);
  const card2 = await fixtures.card(list.id, 1);
  const cardB = await fixtures.card(listB.id);
  return { userA, userB, board, board2, boardB, list, list2, listOther, listB, card, card2, cardB, cleanup };
}

let t: Ctx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  await t?.cleanup();
});
beforeEach(() => signInAs(t.userA.id));

const mk = (name = "x", color = "terracotta", assignTo?: Parameters<typeof labels.createLabel>[3]) =>
  labels.createLabel(t.board.id, name, color, assignTo);

describe("createLabel: validación", () => {
  it("rechaza colores fuera de la paleta (incluidos los antiguos y propiedades heredadas)", async () => {
    for (const color of ["magenta", "red", "toString", "__proto__"]) {
      expectError(await mk("x", color), /Color no válido/);
    }
  });

  it("nombre: máximo, tipo, recorte y vacío -> null", async () => {
    expectError(await mk("a".repeat(LABEL_LIMITS.name + 1)), /50/);
    expectOk(await mk("a".repeat(LABEL_LIMITS.name)));
    expectError(await mk(123 as unknown as string), /Nombre no válido/);
    expect(expectOk(await mk("  Urgente  ")).name).toBe("Urgente");
    const blank = expectOk(await mk("   ", "lake"));
    expect(blank.name).toBeNull();
    expect((await prisma.label.findUniqueOrThrow({ where: { id: blank.id } })).name).toBeNull();
  });

  it("tablero ajeno y sin sesión", async () => {
    expectError(await labels.createLabel(t.boardB.id, "x", "pine"), /Tablero no encontrado/);
    signInAs("");
    expectError(await mk(), /sesión/);
  });
});

describe("createLabel: orden y límite", () => {
  beforeEach(() => prisma.label.deleteMany({ where: { boardId: t.board.id } }));

  it("order consecutivo", async () => {
    for (let i = 0; i < 3; i++) expectOk(await mk(`L${i}`));
    const rows = await prisma.label.findMany({ where: { boardId: t.board.id }, orderBy: { order: "asc" } });
    expect(rows.map((r) => r.order)).toEqual([0, 1, 2]);
  });

  it("20 creaciones a la vez no repiten order", async () => {
    (await Promise.all(Array.from({ length: 20 }, (_, i) => mk(`C${i}`)))).forEach(expectOk);
    const orders = (await prisma.label.findMany({ where: { boardId: t.board.id } })).map((r) => r.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("el límite se respeta con creaciones concurrentes", async () => {
    for (let i = 0; i < LABEL_LIMITS.perBoard - 3; i++) expectOk(await mk(`F${i}`));
    const results = await Promise.all(Array.from({ length: 8 }, () => mk("race")));
    expect(results.filter((r) => r.ok)).toHaveLength(3);
    results.filter((r) => !r.ok).forEach((r) => expectError(r, /más de 50/));
    expect(await prisma.label.count({ where: { boardId: t.board.id } })).toBe(LABEL_LIMITS.perBoard);
  });
});

describe("createLabel + asignación en la misma acción", () => {
  beforeAll(() => prisma.label.deleteMany({ where: { boardId: t.board.id } }));

  it("a una tarjeta y a una lista", async () => {
    const a = expectOk(await mk("x", "pine", { kind: "card", id: t.card.id }));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card.id, labelId: a.id } })).toBe(1);
    const b = expectOk(await mk("x", "pine", { kind: "list", id: t.list.id }));
    expect(await prisma.listLabel.count({ where: { listId: t.list.id, labelId: b.id } })).toBe(1);
  });

  it("destino de otro tablero, ajeno o malformado: falla sin crear nada", async () => {
    const before = await prisma.label.count({ where: { boardId: t.board.id } });
    expectError(await mk("x", "pine", { kind: "list", id: t.listOther.id }), /Datos inválidos/);
    expectError(await mk("x", "pine", { kind: "card", id: t.cardB.id }), /Tarjeta no encontrada/);
    expectError(await mk("x", "pine", null as never), /Datos inválidos/);
    expectError(await mk("x", "pine", { kind: "board", id: t.board.id } as never), /Datos inválidos/);
    expect(await prisma.label.count({ where: { boardId: t.board.id } })).toBe(before);
  });
});

describe("updateLabel / deleteLabel", () => {
  it("edita; vacío -> null; color inválido no cambia nada; ajena falla", async () => {
    const l = expectOk(await mk("Edit"));
    expectOk(await labels.updateLabel(l.id, "", "heather"));
    expect(await prisma.label.findUniqueOrThrow({ where: { id: l.id } })).toMatchObject({ name: null, color: "heather" });
    expectError(await labels.updateLabel(l.id, "x", "nope"));
    expect((await prisma.label.findUniqueOrThrow({ where: { id: l.id } })).color).toBe("heather");
    signInAs(t.userB.id);
    expectError(await labels.updateLabel(l.id, "hack", "pine"), /Etiqueta no encontrada/);
  });

  it("borrar limpia asignaciones; dos veces falla limpiamente", async () => {
    const l = expectOk(await mk("del"));
    await labels.setCardLabel(t.card.id, l.id, true);
    await labels.setListLabel(t.list.id, l.id, true);
    expectOk(await labels.deleteLabel(l.id));
    expect(await prisma.cardLabel.count({ where: { labelId: l.id } })).toBe(0);
    expect(await prisma.listLabel.count({ where: { labelId: l.id } })).toBe(0);
    expectError(await labels.deleteLabel(l.id), /Etiqueta no encontrada/);
    expectError(await labels.setCardLabel(t.card.id, l.id, true), /Etiqueta no encontrada/);
  });
});

describe("setCardLabel / setListLabel", () => {
  let lbl: { id: string };
  beforeAll(async () => {
    signInAs(t.userA.id);
    lbl = expectOk(await mk("asig"));
  });

  it("asignar y quitar son idempotentes", async () => {
    expectOk(await labels.setCardLabel(t.card.id, lbl.id, true));
    expectOk(await labels.setCardLabel(t.card.id, lbl.id, true));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card.id, labelId: lbl.id } })).toBe(1);
    expectOk(await labels.setCardLabel(t.card.id, lbl.id, false));
    expectOk(await labels.setCardLabel(t.card.id, lbl.id, false));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card.id, labelId: lbl.id } })).toBe(0);
  });

  it("asignaciones concurrentes dejan una sola fila", async () => {
    await Promise.all([1, 2, 3].map(() => labels.setCardLabel(t.card2.id, lbl.id, true)));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card2.id, labelId: lbl.id } })).toBe(1);
  });

  it("valida tipo, tablero y propietario", async () => {
    expectError(await labels.setCardLabel(t.card.id, lbl.id, "true" as never), /Datos inválidos/);
    const other = expectOk(await labels.createLabel(t.board2.id, "o", "pine"));
    expectError(await labels.setCardLabel(t.card.id, other.id, true), /Etiqueta no válida/);
    expectError(await labels.setCardLabel(t.cardB.id, lbl.id, true), /Tarjeta no encontrada/);
    expectError(await labels.setListLabel(t.listB.id, lbl.id, true), /Lista no encontrada/);
    expectError(await labels.setListLabel(t.listOther.id, lbl.id, true), /Etiqueta no válida/);
  });

  it("revalida en create/update/delete, no al asignar", async () => {
    revalidated.length = 0;
    const l = expectOk(await mk("rv"));
    await labels.updateLabel(l.id, "rv2", "pine");
    await labels.setCardLabel(t.card.id, l.id, true);
    await labels.setListLabel(t.list.id, l.id, true);
    await labels.deleteLabel(l.id);
    expect(revalidated).toEqual(Array(3).fill(`/boards/${t.board.id}`));
  });
});

describe("persistencia con el resto del tablero", () => {
  let lbl: { id: string };
  beforeAll(async () => {
    signInAs(t.userA.id);
    lbl = expectOk(await mk("persist"));
  });

  it("borrar una lista limpia sus asignaciones y las de sus tarjetas", async () => {
    const l = await fixtures.list(t.board.id, 5);
    const c = await fixtures.card(l.id);
    await labels.setCardLabel(c.id, lbl.id, true);
    await labels.setListLabel(l.id, lbl.id, true);
    expectOk(await lists.deleteList(l.id));
    expect(await prisma.cardLabel.count({ where: { cardId: c.id } })).toBe(0);
    expect(await prisma.listLabel.count({ where: { listId: l.id } })).toBe(0);
    expect(await prisma.label.findUnique({ where: { id: lbl.id } })).not.toBeNull();
  });

  it("archivar y restaurar conserva las etiquetas", async () => {
    await labels.setCardLabel(t.card2.id, lbl.id, true);
    await labels.setListLabel(t.list2.id, lbl.id, true);
    expectOk(await cards.archiveCard(t.card2.id));
    expectOk(await cards.restoreCard(t.card2.id));
    expectOk(await lists.archiveList(t.list2.id));
    expectOk(await lists.restoreList(t.list2.id));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card2.id, labelId: lbl.id } })).toBe(1);
    expect(await prisma.listLabel.count({ where: { listId: t.list2.id, labelId: lbl.id } })).toBe(1);
  });

  it("mover una tarjeta en el mismo tablero conserva etiquetas; a otro tablero las quita", async () => {
    await labels.setCardLabel(t.card.id, lbl.id, true);
    expectOk(await cards.reorderCard(t.card.id, t.list2.id, 0));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card.id } })).toBeGreaterThan(0);
    expectOk(await cards.reorderCard(t.card.id, t.listOther.id, 0));
    expect(await prisma.cardLabel.count({ where: { cardId: t.card.id } })).toBe(0);
    expectOk(await cards.reorderCard(t.card.id, t.list.id, 0));
  });

  it("la página recibe los labelIds en orden de asignación", async () => {
    const a = expectOk(await mk("A"));
    const b = expectOk(await mk("B"));
    const c = await fixtures.card(t.list.id, 9);
    await labels.setCardLabel(c.id, b.id, true);
    await new Promise((r) => setTimeout(r, 5));
    await labels.setCardLabel(c.id, a.id, true);
    const row = await prisma.card.findUniqueOrThrow({
      where: { id: c.id },
      include: { labels: { orderBy: { createdAt: "asc" }, select: { labelId: true } } },
    });
    expect(row.labels.map((l) => l.labelId)).toEqual([b.id, a.id]);
  });
});

describe("reorderLabels", () => {
  it("acepta el orden completo y rechaza incompleto, duplicado, ajeno o no-array", async () => {
    const ids = (await prisma.label.findMany({ where: { boardId: t.board.id }, orderBy: { order: "asc" } })).map((l) => l.id);
    const reversed = [...ids].reverse();
    expectOk(await labels.reorderLabels(t.board.id, reversed));
    const after = await prisma.label.findMany({ where: { boardId: t.board.id }, orderBy: { order: "asc" } });
    expect(after.map((l) => l.id)).toEqual(reversed);
    expectError(await labels.reorderLabels(t.board.id, ids.slice(1)), /sincronizadas/);
    expectError(await labels.reorderLabels(t.board.id, [ids[0], ids[0], ...ids.slice(2)]), /Datos inválidos/);
    const foreign = (await prisma.label.findFirstOrThrow({ where: { boardId: t.board2.id } })).id;
    expectError(await labels.reorderLabels(t.board.id, [...ids.slice(1), foreign]), /sincronizadas/);
    expectError(await labels.reorderLabels(t.board.id, "x" as never), /Datos inválidos/);
  });
});
