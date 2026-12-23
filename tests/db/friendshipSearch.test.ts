/*
 * Búsqueda de usuarios por email y su límite, contra la BD.
 * `npm run test:db`
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "@/app/actions/friendship";
import { friendshipKey } from "@/lib/friendship";
import { searchKey } from "@/lib/searchRateLimit";
import { createTestUsers, expectError, expectOk, prisma, signInAs } from "./helpers";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

let users: Awaited<ReturnType<typeof createTestUsers>>["users"];
let cleanup: () => Promise<void>;

// Los contadores no se borran en cascada con el usuario
const resetLimit = () =>
  prisma.loginAttempt.deleteMany({ where: { key: { in: users.map((u) => searchKey(u.id)) } } });

beforeAll(async () => {
  ({ users, cleanup } = await createTestUsers(3));
});
afterAll(async () => {
  await resetLimit();
  await cleanup?.();
});
beforeEach(async () => {
  await resetLimit();
  signInAs(users[0].id);
});

const search = (email: string) => actions.searchUserByEmail(email);

describe("searchUserByEmail", () => {
  it("devuelve solo los campos públicos", async () => {
    const other = users[1];
    expect(expectOk(await search(`  ${other.email} `))).toEqual({
      id: other.id,
      name: other.email.split("@")[0],
      avatarUrl: null,
    });
  });

  it("solo coincide el email completo", async () => {
    const [local, domain] = users[1].email.split("@");
    for (const email of [local, `@${domain}`, "%", users[1].email.slice(1)]) {
      expect(expectOk(await search(email))).toBeNull();
    }
  });

  it("quien te ha bloqueado no aparece", async () => {
    const [me, , blocker] = users;
    await prisma.friendship.create({
      data: { ...friendshipKey(me.id, blocker.id), status: "blocked", actionUserId: blocker.id },
    });
    expect(expectOk(await search(blocker.email))).toBeNull();
  });

  it("rechaza el propio email, el vacío y la falta de sesión", async () => {
    expectError(await search(users[0].email), /propio email/);
    expectError(await search("   "), /requerido/);
    signInAs("");
    expectError(await search(users[1].email), /sesión/);
  });
});

describe("límite de búsquedas", () => {
  it("admite 10 cada 15 minutos, también en paralelo, y es por usuario", async () => {
    const results = await Promise.all(Array.from({ length: 15 }, () => search("nadie@example.test")));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expectError(await search(users[1].email), /Demasiadas búsquedas.*15 minutos/);

    signInAs(users[1].id);
    expectOk(await search("nadie@example.test"));
  });

  it("se recupera al caducar la ventana", async () => {
    await prisma.loginAttempt.create({
      data: { key: searchKey(users[0].id), count: 10, expiresAt: new Date(Date.now() - 1000) },
    });
    expectOk(await search("nadie@example.test"));
  });
});
