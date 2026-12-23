/*
 * Amistades: Server Actions reales contra la BD.
 * `npm run test:db`
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as actions from "@/app/actions/friendship";
import { friendshipKey, getRelation } from "@/lib/friendship";
import { createTestUsers, expectError, expectOk, prisma, signInAs } from "./helpers";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

let a: string;
let b: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(2);
  [a, b] = created.users.map((u) => u.id);
  cleanup = created.cleanup;
});
afterAll(async () => {
  await cleanup?.();
});
beforeEach(async () => {
  await prisma.friendship.deleteMany({ where: friendshipKey(a, b) });
});

/** Ejecuta una acción como `userId`. */
const as = <T>(userId: string, action: () => Promise<T>) => {
  signInAs(userId);
  return action();
};
const send = () => as(a, () => actions.sendFriendRequest(b));
const relation = () => getRelation(a, b);

describe("solicitudes", () => {
  it("enviar, aceptar y eliminar", async () => {
    expectOk(await send());
    expect(await relation()).toBe("request_sent");
    expectError(await send(), /Ya has enviado/);
    expectError(await as(a, () => actions.acceptFriendRequest(b)), /no encontrada/);

    expectOk(await as(b, () => actions.acceptFriendRequest(a)));
    expect(await relation()).toBe("friends");

    expectOk(await as(b, () => actions.removeFriend(a)));
    expect(await relation()).toBe("none");
  });

  it("cancelar", async () => {
    expectOk(await send());
    expectError(await as(b, () => actions.cancelFriendRequest(a)), /no encontrada/);
    expectOk(await as(a, () => actions.cancelFriendRequest(b)));
    expect(await relation()).toBe("none");
  });

  it("tras un rechazo solo puede volver a enviar quien rechazó", async () => {
    expectOk(await send());
    expectOk(await as(b, () => actions.rejectFriendRequest(a)));
    expectError(await send(), /No puedes enviar/);

    expectOk(await as(b, () => actions.sendFriendRequest(a)));
    expect(await relation()).toBe("request_received");
  });

  it("si los dos envían a la vez queda una sola solicitud", async () => {
    // Las dos guardas ven "none" antes de que se escriba nada: decide la clave primaria.
    // La sesión simulada es global, así que se cambia al entrar en la segunda acción
    signInAs(a);
    const first = actions.sendFriendRequest(b);
    await Promise.resolve();
    signInAs(b);
    const results = await Promise.all([first, actions.sendFriendRequest(a)]);

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await prisma.friendship.count({ where: friendshipKey(a, b) })).toBe(1);
  });
});

describe("bloqueo", () => {
  it("bloquea sin relación previa y solo desbloquea quien bloqueó", async () => {
    expectOk(await as(a, () => actions.blockUser(b)));
    expect(await relation()).toBe("blocked_by_me");

    expectError(await as(b, () => actions.sendFriendRequest(a)), /No puedes enviar/);
    expectError(await as(b, () => actions.blockUser(a)), /No puedes bloquear/);
    expectError(await as(b, () => actions.unblockUser(a)), /No has bloqueado/);
    expect(await relation()).toBe("blocked_by_me");

    expectOk(await as(a, () => actions.unblockUser(b)));
    expect(await relation()).toBe("none");
  });

  it("bloquea a un amigo", async () => {
    expectOk(await send());
    expectOk(await as(b, () => actions.acceptFriendRequest(a)));
    expectOk(await as(b, () => actions.blockUser(a)));
    expect(await relation()).toBe("blocked_by_them");
  });
});

describe("validación", () => {
  it("sin sesión, contra uno mismo o con un usuario inexistente", async () => {
    expectError(await as("", () => actions.sendFriendRequest(b)), /sesión/);
    expectError(await as(a, () => actions.sendFriendRequest(a)), /contigo mismo/);
    expectError(await as(a, () => actions.sendFriendRequest("no-existe")), /no encontrado/);
    expectError(await as(a, () => actions.blockUser("no-existe")), /no encontrado/);
  });
});
