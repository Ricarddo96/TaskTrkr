/*
 * Acceso colaborativo: restricciones de BoardMembership/BoardInvite y reglas de
 * getBoardAccess / require*Access. `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

import {
  getBoardAccess,
  requireBoardAccess,
  requireCardAccess,
  requireLabelAccess,
  requireListAccess,
} from "@/lib/ownership";
import { friendshipKey } from "@/lib/friendship";
import { createTestUsers, fixtures, prisma, signInAs } from "./helpers";

let owner: string, editor: string, viewer: string, pending: string, friend: string, stranger: string;
let boardId: string, listId: string, cardId: string, labelId: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(6);
  [owner, editor, viewer, pending, friend, stranger] = created.users.map((u) => u.id);
  cleanup = created.cleanup;

  const board = await fixtures.board(owner);
  boardId = board.id;
  listId = (await fixtures.list(boardId)).id;
  cardId = (await fixtures.card(listId)).id;
  labelId = (await prisma.label.create({ data: { boardId, color: "green" } })).id;

  const joinedAt = new Date();
  await prisma.boardMembership.createMany({
    data: [
      { boardId, userId: editor, role: "Editor", joinedAt },
      { boardId, userId: viewer, role: "Viewer", joinedAt },
      { boardId, userId: pending, role: "Editor" }, // invitación sin aceptar
    ],
  });
  await prisma.friendship.create({
    data: { ...friendshipKey(owner, friend), status: "Accepted", actionUserId: owner },
  });
});
afterAll(async () => {
  await cleanup?.();
});

describe("restricciones", () => {
  it("una membresía por usuario y tablero; se borra con el tablero", async () => {
    await expect(
      prisma.boardMembership.create({ data: { boardId, userId: editor } })
    ).rejects.toMatchObject({ code: "P2002" });
    const temp = await fixtures.board(owner);
    await prisma.boardMembership.create({ data: { boardId: temp.id, userId: editor } });
    await prisma.board.delete({ where: { id: temp.id } });
    expect(await prisma.boardMembership.count({ where: { boardId: temp.id } })).toBe(0);
  });

  it("invitedById pasa a null si quien invitó borra su cuenta", async () => {
    const [guest, inviter] = (await createTestUsers(2)).users;
    const temp = await fixtures.board(owner);
    await prisma.boardMembership.create({
      data: { boardId: temp.id, userId: guest.id, invitedById: inviter.id },
    });
    await prisma.user.delete({ where: { id: inviter.id } });
    const row = await prisma.boardMembership.findUniqueOrThrow({
      where: { boardId_userId: { boardId: temp.id, userId: guest.id } },
    });
    expect(row.invitedById).toBeNull();
    await prisma.board.delete({ where: { id: temp.id } });
    await prisma.user.delete({ where: { id: guest.id } });
  });

  it("BoardInvite: token único y límites de uso coherentes", async () => {
    const data = { boardId, createdById: owner, expiresAt: new Date(Date.now() + 1e6) };
    await prisma.boardInvite.create({ data: { ...data, tokenHash: "h1", maxUses: 2 } });
    await expect(prisma.boardInvite.create({ data: { ...data, tokenHash: "h1" } })).rejects.toMatchObject({
      code: "P2002",
    });
    await expect(
      prisma.boardInvite.create({ data: { ...data, tokenHash: "h2", maxUses: 0 } })
    ).rejects.toThrow(/max_uses_check/);
    await expect(
      prisma.boardInvite.update({ where: { tokenHash: "h1" }, data: { uses: 3 } })
    ).rejects.toThrow(/uses_check/);
    await prisma.boardInvite.deleteMany({ where: { boardId } });
  });

  it("los tableros existentes son Private por defecto", async () => {
    expect((await prisma.board.findUniqueOrThrow({ where: { id: boardId } })).visibility).toBe("Private");
  });
});

describe("getBoardAccess en un tablero Private", () => {
  const roleOf = async (userId: string) => (await getBoardAccess(boardId, userId))?.role ?? null;

  it("da el rol correcto a cada usuario", async () => {
    expect(await roleOf(owner)).toBe("owner");
    expect(await roleOf(editor)).toBe("editor");
    expect(await roleOf(viewer)).toBe("viewer");
  });

  it("no da acceso a invitaciones pendientes, amigos ni desconocidos", async () => {
    expect(await roleOf(pending)).toBeNull();
    expect(await roleOf(friend)).toBeNull();
    expect(await roleOf(stranger)).toBeNull();
  });

  it("un tablero inexistente da null", async () => {
    expect(await getBoardAccess("00000000-0000-0000-0000-000000000000", owner)).toBeNull();
  });

  it("aceptar la invitación da acceso, rechazarla (borrar la fila) lo quita", async () => {
    await prisma.boardMembership.update({
      where: { boardId_userId: { boardId, userId: pending } },
      data: { joinedAt: new Date() },
    });
    expect(await roleOf(pending)).toBe("editor");
    await prisma.boardMembership.delete({ where: { boardId_userId: { boardId, userId: pending } } });
    expect(await roleOf(pending)).toBeNull();
  });
});

describe("visibilidad Workspace", () => {
  const roleOf = async (userId: string) => (await getBoardAccess(boardId, userId))?.role ?? null;

  it("los amigos aceptados del propietario ven el tablero como viewer", async () => {
    await prisma.board.update({ where: { id: boardId }, data: { visibility: "Workspace" } });
    expect(await roleOf(friend)).toBe("viewer");
    expect(await roleOf(stranger)).toBeNull();
    expect(await roleOf(editor)).toBe("editor"); // la membresía manda sobre la visibilidad
  });

  it("un bloqueo o una solicitud pendiente quitan el acceso", async () => {
    const key = friendshipKey(owner, friend);
    const where = { userLowId_userHighId: key };
    await prisma.friendship.update({ where, data: { status: "blocked" } });
    expect(await roleOf(friend)).toBeNull();
    await prisma.friendship.update({ where, data: { status: "Pending" } });
    expect(await roleOf(friend)).toBeNull();
    await prisma.friendship.update({ where, data: { status: "Accepted" } });
    expect(await roleOf(friend)).toBe("viewer");
  });

  it("volver a Private lo oculta de nuevo", async () => {
    await prisma.board.update({ where: { id: boardId }, data: { visibility: "Private" } });
    expect(await roleOf(friend)).toBeNull();
  });
});

describe("require*Access", () => {
  const rejects = async (fn: () => Promise<unknown>, message: RegExp) =>
    expect(fn()).rejects.toThrow(message);

  it("tablero: exige el rol mínimo", async () => {
    signInAs(viewer);
    await requireBoardAccess(boardId, "viewer");
    await rejects(() => requireBoardAccess(boardId, "editor"), /permiso/);
    signInAs(editor);
    await requireBoardAccess(boardId, "editor");
    await rejects(() => requireBoardAccess(boardId, "owner"), /permiso/);
    signInAs(owner);
    expect((await requireBoardAccess(boardId, "owner")).role).toBe("owner");
  });

  it("lista, tarjeta y etiqueta heredan el rol del tablero", async () => {
    signInAs(editor);
    expect((await requireListAccess(listId, "editor")).list.boardId).toBe(boardId);
    expect((await requireCardAccess(cardId, "editor")).card.list.boardId).toBe(boardId);
    expect((await requireLabelAccess(labelId, "editor")).label.id).toBe(labelId);

    signInAs(viewer);
    await requireCardAccess(cardId, "viewer");
    await rejects(() => requireListAccess(listId, "editor"), /permiso/);
    await rejects(() => requireCardAccess(cardId, "editor"), /permiso/);
    await rejects(() => requireLabelAccess(labelId, "editor"), /permiso/);
  });

  it("un desconocido recibe 'no encontrado', igual que con un id inexistente", async () => {
    signInAs(stranger);
    await rejects(() => requireBoardAccess(boardId, "viewer"), /Tablero no encontrado/);
    await rejects(() => requireListAccess(listId, "viewer"), /Lista no encontrada/);
    await rejects(() => requireCardAccess(cardId, "viewer"), /Tarjeta no encontrada/);
    await rejects(() => requireLabelAccess(labelId, "viewer"), /Etiqueta no encontrada/);
  });

  it("sin sesión falla", async () => {
    signInAs("");
    await rejects(() => requireBoardAccess(boardId, "viewer"), /sesión/);
  });
});
