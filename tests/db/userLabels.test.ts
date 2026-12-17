/*
 * Etiquetas de usuario (tableros en /boards): Server Actions reales contra la BD.
 * `npm run test:db`
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as boards from "@/app/actions/boards";
import * as userLabels from "@/app/actions/userLabels";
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

let t: Awaited<ReturnType<typeof setup>>;
async function setup() {
  const { users, cleanup } = await createTestUsers(2);
  const [userA, userB] = users;
  const board = await fixtures.board(userA.id, "A1");
  const board2 = await fixtures.board(userA.id, "A2");
  const boardB = await fixtures.board(userB.id, "ajeno");
  return { userA, userB, board, board2, boardB, cleanup };
}
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => {
  await t?.cleanup();
});
beforeEach(() => signInAs(t.userA.id));

const countFor = (userId: string) => prisma.userLabel.count({ where: { userId } });

describe("createUserLabel", () => {
  it("valida color y nombre igual que las de tablero", async () => {
    expectError(await userLabels.createUserLabel("x", "red"), /Color no válido/);
    expectError(await userLabels.createUserLabel("a".repeat(LABEL_LIMITS.name + 1), "pine"), /50/);
    const l = expectOk(await userLabels.createUserLabel("  Trabajo ", "lake"));
    expect(l).toMatchObject({ name: "Trabajo", color: "lake" });
    const row = await prisma.userLabel.findUniqueOrThrow({ where: { id: l.id } });
    expect(row.userId).toBe(t.userA.id);
  });

  it("sin sesión falla", async () => {
    signInAs("");
    expectError(await userLabels.createUserLabel("x", "pine"), /sesión/);
  });

  it("con boardId la asigna en la misma acción; tablero ajeno falla sin crear nada", async () => {
    const l = expectOk(await userLabels.createUserLabel("Asig", "pine", t.board.id));
    expect(await prisma.boardUserLabel.count({ where: { boardId: t.board.id, labelId: l.id } })).toBe(1);
    const before = await countFor(t.userA.id);
    expectError(await userLabels.createUserLabel("x", "pine", t.boardB.id), /Tablero no encontrado/);
    expect(await countFor(t.userA.id)).toBe(before);
  });

  it("orders únicos y límite por usuario con creaciones concurrentes", async () => {
    await prisma.userLabel.deleteMany({ where: { userId: t.userA.id } });
    (await Promise.all(Array.from({ length: 10 }, (_, i) => userLabels.createUserLabel(`C${i}`, "sand")))).forEach(expectOk);
    const orders = (await prisma.userLabel.findMany({ where: { userId: t.userA.id } })).map((l) => l.order);
    expect(new Set(orders).size).toBe(10);

    for (let i = 10; i < LABEL_LIMITS.perUser - 2; i++) expectOk(await userLabels.createUserLabel(`F${i}`, "sand"));
    const results = await Promise.all(Array.from({ length: 6 }, () => userLabels.createUserLabel("race", "amber")));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    results.filter((r) => !r.ok).forEach((r) => expectError(r, /más de 50/));
    expect(await countFor(t.userA.id)).toBe(LABEL_LIMITS.perUser);
  });

  it("el límite es por usuario: otro usuario puede seguir creando", async () => {
    signInAs(t.userB.id);
    expectOk(await userLabels.createUserLabel("B", "pine"));
  });
});

describe("update / delete / reorder", () => {
  let mine: { id: string };
  beforeAll(async () => {
    await prisma.userLabel.deleteMany({ where: { userId: t.userA.id } });
    signInAs(t.userA.id);
    mine = expectOk(await userLabels.createUserLabel("Mía", "pine"));
  });

  it("solo el dueño puede editar o borrar", async () => {
    signInAs(t.userB.id);
    expectError(await userLabels.updateUserLabel(mine.id, "hack", "pine"), /Etiqueta no encontrada/);
    expectError(await userLabels.deleteUserLabel(mine.id), /Etiqueta no encontrada/);
    signInAs(t.userA.id);
    expectOk(await userLabels.updateUserLabel(mine.id, "", "glacier"));
    expect(await prisma.userLabel.findUniqueOrThrow({ where: { id: mine.id } })).toMatchObject({ name: null, color: "glacier" });
  });

  it("reorderUserLabels: completo ok; incompleto o con ajenas falla", async () => {
    const other = expectOk(await userLabels.createUserLabel("Otra", "stone"));
    expectOk(await userLabels.reorderUserLabels([other.id, mine.id]));
    const rows = await prisma.userLabel.findMany({ where: { userId: t.userA.id }, orderBy: { order: "asc" } });
    expect(rows.map((r) => r.id)).toEqual([other.id, mine.id]);
    expectError(await userLabels.reorderUserLabels([mine.id]), /sincronizadas/);
    const foreign = (await prisma.userLabel.findFirstOrThrow({ where: { userId: t.userB.id } })).id;
    expectError(await userLabels.reorderUserLabels([mine.id, foreign]), /sincronizadas/);
    expectError(await userLabels.reorderUserLabels([mine.id, mine.id]), /Datos inválidos/);
  });

  it("revalida /boards en create/update/delete, no al asignar", async () => {
    revalidated.length = 0;
    const l = expectOk(await userLabels.createUserLabel("rv", "pine"));
    await userLabels.updateUserLabel(l.id, "rv2", "pine");
    await userLabels.setBoardLabel(t.board.id, l.id, true);
    await userLabels.deleteUserLabel(l.id);
    expect(revalidated).toEqual(["/boards", "/boards", "/boards"]);
  });
});

describe("setBoardLabel y persistencia", () => {
  let lbl: { id: string };
  beforeAll(async () => {
    signInAs(t.userA.id);
    lbl = expectOk(await userLabels.createUserLabel("Asignable", "meadow"));
  });

  it("idempotente al asignar y al quitar", async () => {
    expectOk(await userLabels.setBoardLabel(t.board.id, lbl.id, true));
    expectOk(await userLabels.setBoardLabel(t.board.id, lbl.id, true));
    expect(await prisma.boardUserLabel.count({ where: { boardId: t.board.id, labelId: lbl.id } })).toBe(1);
    expectOk(await userLabels.setBoardLabel(t.board.id, lbl.id, false));
    expectOk(await userLabels.setBoardLabel(t.board.id, lbl.id, false));
    expect(await prisma.boardUserLabel.count({ where: { boardId: t.board.id, labelId: lbl.id } })).toBe(0);
  });

  it("no se puede usar en tableros ajenos ni con etiquetas ajenas", async () => {
    expectError(await userLabels.setBoardLabel(t.boardB.id, lbl.id, true), /Tablero no encontrado/);
    const foreign = (await prisma.userLabel.findFirstOrThrow({ where: { userId: t.userB.id } })).id;
    expectError(await userLabels.setBoardLabel(t.board.id, foreign, true), /Etiqueta no encontrada/);
    expectError(await userLabels.setBoardLabel(t.board.id, lbl.id, 1 as never), /Datos inválidos/);
  });

  it("borrar un tablero o la etiqueta limpia las asignaciones", async () => {
    const extra = await fixtures.board(t.userA.id, "temporal");
    await userLabels.setBoardLabel(extra.id, lbl.id, true);
    await userLabels.setBoardLabel(t.board2.id, lbl.id, true);
    expectOk(await boards.deleteBoard(extra.id));
    expect(await prisma.boardUserLabel.count({ where: { boardId: extra.id } })).toBe(0);
    expectOk(await userLabels.deleteUserLabel(lbl.id));
    expect(await prisma.boardUserLabel.count({ where: { labelId: lbl.id } })).toBe(0);
    expect(await prisma.board.findUnique({ where: { id: t.board2.id } })).not.toBeNull();
  });

  it("reordenar tableros no toca sus etiquetas", async () => {
    const l = expectOk(await userLabels.createUserLabel("Fija", "lake", t.board.id));
    const ids = (await prisma.board.findMany({ where: { ownerId: t.userA.id }, orderBy: { order: "asc" } })).map((b) => b.id);
    expectOk(await boards.reorderBoards([...ids].reverse()));
    expect(await prisma.boardUserLabel.count({ where: { boardId: t.board.id, labelId: l.id } })).toBe(1);
  });

  it("borrar el usuario borra sus etiquetas (cascada)", async () => {
    const { users, cleanup } = await createTestUsers(1);
    signInAs(users[0].id);
    const l = expectOk(await userLabels.createUserLabel("temporal", "pine"));
    await cleanup();
    expect(await prisma.userLabel.findUnique({ where: { id: l.id } })).toBeNull();
  });
});
