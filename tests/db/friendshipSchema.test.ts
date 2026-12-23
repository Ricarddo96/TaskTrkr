/*
 * Amistades: garantías de la propia BD (migración add_friendship).
 * `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUsers, prisma } from "./helpers";

let low: string;
let high: string;
let other: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(3);
  [low, high, other] = created.users.map((u) => u.id).sort();
  cleanup = created.cleanup;
});
afterAll(async () => {
  await cleanup?.();
});

const insert = (userLowId: string, userHighId: string, actionUserId: string) =>
  prisma.friendship.create({ data: { userLowId, userHighId, actionUserId } });

describe("restricciones", () => {
  it("rechaza ids desordenados, a uno mismo y un actor ajeno", async () => {
    await expect(insert(high, low, low)).rejects.toThrow(/ordered_pair_check/);
    await expect(insert(low, low, low)).rejects.toThrow(/ordered_pair_check/);
    await expect(insert(low, high, other)).rejects.toThrow(/action_user_check/);
  });

  it("admite una sola fila por pareja y la borra con el usuario", async () => {
    expect(await insert(low, high, high)).toMatchObject({ status: "Pending" });
    await expect(insert(low, high, low)).rejects.toMatchObject({ code: "P2002" });
    await prisma.user.delete({ where: { id: high } });
    expect(await prisma.friendship.count({ where: { userLowId: low } })).toBe(0);
  });
});
