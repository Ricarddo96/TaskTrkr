/*
 * Validaciones de amistad (lib/friendship.ts), con Prisma y la sesión simulados.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as friendship from "@/lib/friendship";

const db = vi.hoisted(() => ({
  friendship: { findUnique: vi.fn(), count: vi.fn() },
  user: { findUnique: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/authUser", () => ({ requireSession: async () => ({ userId: "b" }) }));

type Status = "Pending" | "Accepted" | "Rejected" | "blocked";
const row = (status: Status, actionUserId: string) => ({ status, actionUserId });

// El usuario con sesión es "b"; "a" va delante en la clave y "c" detrás
const CASES = [
  ["none", null],
  ["friends", row("Accepted", "a")],
  ["request_sent", row("Pending", "b")],
  ["request_received", row("Pending", "a")],
  ["rejected_by_me", row("Rejected", "b")],
  ["rejected_by_them", row("Rejected", "a")],
  ["blocked_by_me", row("blocked", "b")],
  ["blocked_by_them", row("blocked", "a")],
] as const;

const GUARDS = {
  requireCanSendRequest: ["none", "rejected_by_me"],
  requireIncomingRequest: ["request_received"],
  requireOutgoingRequest: ["request_sent"],
  requireFriend: ["friends"],
  requireCanBlock: [
    "none",
    "friends",
    "request_sent",
    "request_received",
    "rejected_by_me",
    "rejected_by_them",
  ],
  requireBlockedByMe: ["blocked_by_me"],
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  db.user.findUnique.mockResolvedValue({ id: "a" });
});

describe("friendshipKey", () => {
  it("ordena los ids vengan como vengan", () => {
    const key = { userLowId: "a", userHighId: "b" };
    expect(friendship.friendshipKey("a", "b")).toEqual(key);
    expect(friendship.friendshipKey("b", "a")).toEqual(key);
  });
});

describe.each(CASES)("relación %s", (relation, stored) => {
  beforeEach(() => db.friendship.findUnique.mockResolvedValue(stored));

  it("se deduce de la fila", async () => {
    expect(await friendship.getRelation("b", "a")).toBe(relation);
    expect(await friendship.areFriends("b", "a")).toBe(relation === "friends");
    expect(await friendship.hasPendingRequest("b", "a")).toBe(relation.startsWith("request_"));
  });

  it.each(Object.entries(GUARDS))("%s", async (name, allowed) => {
    const result = friendship[name as keyof typeof GUARDS]("a");
    if ((allowed as readonly string[]).includes(relation)) {
      await expect(result).resolves.toMatchObject({ userId: "b", otherId: "a", relation });
    } else {
      await expect(result).rejects.toThrow();
    }
  });
});

describe("validación del destinatario", () => {
  it("no permite actuar sobre uno mismo ni sin id", async () => {
    await expect(friendship.requireCanSendRequest("b")).rejects.toThrow(/contigo mismo/);
    await expect(friendship.requireCanSendRequest("  ")).rejects.toThrow(/requerido/);
    expect(db.friendship.findUnique).not.toHaveBeenCalled();
  });

  it("rechaza un usuario que no existe", async () => {
    db.user.findUnique.mockResolvedValue(null);
    await expect(friendship.requireCanSendRequest("c")).rejects.toThrow(/Usuario no encontrado/);
    await expect(friendship.requireCanBlock("c")).rejects.toThrow(/Usuario no encontrado/);
  });
});
