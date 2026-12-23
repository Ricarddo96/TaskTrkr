/*
 * Amistades: lecturas de lib/friendship.ts contra la BD.
 * `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/users/[id]/avatar/route";
import * as queries from "@/lib/friendship";
import { createTestUsers, prisma, signInAs } from "./helpers";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);

const AVATAR = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
const AT = new Date("2026-01-01T00:00:00Z");

let me: string;
let emails: Map<string, string>;
let ids: Record<"zoe" | "ana" | "anon" | "incoming" | "sent" | "blocked" | "blocker" | "rejected", string>;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(9);
  cleanup = created.cleanup;
  const [self, ...others] = created.users.map((u) => u.id);
  me = self;
  emails = new Map(created.users.map((u) => [u.id, u.email]));
  const [zoe, ana, anon, incoming, sent, blocked, blocker, rejected] = others;
  ids = { zoe, ana, anon, incoming, sent, blocked, blocker, rejected };

  for (const [id, name] of [[zoe, "Zoe"], [ana, "Ana"], [incoming, "Iván"]]) {
    await prisma.user.update({ where: { id }, data: { name } });
  }
  await prisma.user.updateMany({
    where: { id: { in: others } },
    data: { avatar: AVATAR, avatarType: "image/png", avatarUpdatedAt: AT },
  });
  const relate = (otherId: string, status: "Pending" | "Accepted" | "Rejected" | "blocked", actionUserId: string) =>
    prisma.friendship.create({
      data: { ...queries.friendshipKey(me, otherId), status, actionUserId },
    });
  await Promise.all([
    relate(zoe, "Accepted", zoe),
    relate(ana, "Accepted", me),
    relate(anon, "Accepted", anon),
    relate(incoming, "Pending", incoming),
    relate(sent, "Pending", me),
    relate(blocked, "blocked", me),
    relate(blocker, "blocked", blocker),
    relate(rejected, "Rejected", rejected),
  ]);
});
afterAll(async () => {
  await cleanup?.();
});

const url = (id: string) => `/api/users/${id}/avatar?v=${AT.getTime()}`;
/** Sin nombre, se muestra la parte local del email. */
const person = (id: string, name = emails.get(id)!.split("@")[0]) => ({ id, name, avatarUrl: url(id) });

// toEqual compara el objeto entero: un email o una contraseña de más harían fallar el test
describe("lecturas", () => {
  it("amigos, por nombre visible", async () => {
    // "Ana" y "Zoe" tienen nombre; el tercero usa su email ("vitest-...")
    expect(await queries.getFriends(me)).toEqual([
      person(ids.ana, "Ana"),
      person(ids.anon),
      person(ids.zoe, "Zoe"),
    ]);
    // Sin avatar, la URL es null
    expect(await queries.getFriends(ids.ana)).toEqual([
      { id: me, name: emails.get(me)!.split("@")[0], avatarUrl: null },
    ]);
  });

  it("solicitudes recibidas y enviadas", async () => {
    const sentAt = expect.any(Date);
    expect(await queries.getIncomingRequests(me)).toEqual([{ ...person(ids.incoming, "Iván"), sentAt }]);
    expect(await queries.getSentRequests(me)).toEqual([{ ...person(ids.sent), sentAt }]);
    expect(await queries.countIncomingRequests(me)).toBe(1);
  });

  it("bloqueados: solo los que bloqueé yo", async () => {
    expect(await queries.getBlockedUsers(me)).toEqual([person(ids.blocked)]);
    expect(await queries.getBlockedUsers(ids.blocked)).toEqual([]);
  });
});

describe("GET /api/users/[id]/avatar", () => {
  const get = (viewer: string, id: string, headers?: HeadersInit) => {
    signInAs(viewer);
    return GET(new Request("http://test/avatar", { headers }), { params: Promise.resolve({ id }) });
  };

  it("sin sesión responde 401", async () => {
    expect((await get("", ids.zoe)).status).toBe(401);
  });

  it("lo sirve a amigos, solicitudes y a quien bloqueó", async () => {
    for (const id of [ids.zoe, ids.incoming, ids.sent, ids.blocked]) {
      const response = await get(me, id);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("image/png");
      expect(response.headers.get("cache-control")).toBe("private, no-cache");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(AVATAR);
    }
  });

  it("lo sirve a desconocidos y rechazados, que pueden encontrarlo al buscar", async () => {
    expect((await get(me, ids.rejected)).status).toBe(200);
    expect((await get(ids.zoe, ids.ana)).status).toBe(200);
  });

  it("responde 404 si te ha bloqueado o no existe", async () => {
    for (const id of [ids.blocker, "no-existe"]) {
      expect((await get(me, id)).status).toBe(404);
    }
  });

  it("con el mismo ETag responde 304, pero no si se ha perdido el permiso", async () => {
    const etag = { "if-none-match": `"${AT.getTime()}"` };
    expect((await get(me, ids.anon, etag)).status).toBe(304);
    await prisma.friendship.update({
      where: { userLowId_userHighId: queries.friendshipKey(me, ids.anon) },
      data: { status: "blocked", actionUserId: ids.anon },
    });
    expect((await get(me, ids.anon, etag)).status).toBe(404);
  });
});
