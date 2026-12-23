import { expect } from "vitest";
import { ActionError, type ActionResult } from "@/lib/actionResult";
import { prisma } from "@/lib/prisma";

/*
 * Utilidades de los tests de integración. Las Server Actions se ejecutan de verdad contra
 * la BD de DATABASE_URL; solo se sustituyen la sesión (cookies) y revalidatePath:
 *
 *   vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
 *   vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);
 */

export const session = { userId: "" };
export const revalidated: string[] = [];

/** Cambia el usuario "con sesión" ("" = sin sesión). */
export const signInAs = (userId: string) => {
  session.userId = userId;
};

export const authModule = {
  getSession: async () =>
    session.userId ? { userId: session.userId, email: "test@example.test" } : null,
  requireSession: async () => {
    if (!session.userId) throw new ActionError("Tu sesión ha caducado, vuelve a iniciar sesión");
    return { userId: session.userId, email: "test@example.test" };
  },
};

export const cacheModule = {
  revalidatePath: (path: string) => {
    revalidated.push(path);
  },
};

/** Crea usuarios temporales; `cleanup` los borra (y todo lo suyo, en cascada). */
export async function createTestUsers(count: number) {
  const tag = `vitest-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const users = await Promise.all(
    Array.from({ length: count }, (_, i) =>
      prisma.user.create({ data: { email: `${tag}-${i}@example.test`, password: "x" } })
    )
  );
  const cleanup = async () => {
    await prisma.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
    signInAs("");
  };
  return { users, cleanup };
}

export const fixtures = {
  board: (ownerId: string, title = "B") => prisma.board.create({ data: { title, ownerId } }),
  list: (boardId: string, order = 0) => prisma.list.create({ data: { title: "L", boardId, order } }),
  card: (listId: string, order = 0) => prisma.card.create({ data: { title: "C", listId, order } }),
};

export function expectOk<T>(result: ActionResult<T>): T {
  expect(result, result.ok ? undefined : `error: ${result.error}`).toMatchObject({ ok: true });
  return (result as { ok: true; data: T }).data;
}

export function expectError(result: ActionResult<unknown>, message?: RegExp) {
  expect(result.ok).toBe(false);
  if (message && !result.ok) expect(result.error).toMatch(message);
}

export { prisma };
