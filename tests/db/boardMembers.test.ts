/*
 * Miembros e invitaciones (app/actions/boardMembers.ts). `npm run test:db`
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

import {
  acceptInvitation,
  acceptInviteLink,
  changeMemberRole,
  createInviteLink,
  declineInvitation,
  inviteMember,
  leaveBoard,
  removeMember,
  revokeInviteLink,
  setBoardVisibility,
} from "@/app/actions/boardMembers";
import { getBoardAccess } from "@/lib/ownership";
import { friendshipKey } from "@/lib/friendship";
import { getMembersData, getPendingInvitations, hashToken, MAX_MEMBERS } from "@/lib/boardMembers";
import { createTestUsers, expectError, expectOk, fixtures, prisma, signInAs } from "./helpers";

let owner: string, a: string, b: string, c: string, stranger: string;
let boardId: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(5);
  [owner, a, b, c, stranger] = created.users.map((u) => u.id);
  cleanup = created.cleanup;
});
afterAll(async () => {
  await cleanup?.();
});
beforeEach(async () => {
  // Tablero limpio para cada test
  await prisma.board.deleteMany({ where: { ownerId: owner } });
  await prisma.friendship.deleteMany({ where: { OR: [{ userLowId: owner }, { userHighId: owner }] } });
  await prisma.loginAttempt.deleteMany({ where: { key: { startsWith: "invite:" } } });
  boardId = (await fixtures.board(owner, "Compartido")).id;
  signInAs(owner);
});

const membership = (userId: string) =>
  prisma.boardMembership.findUnique({ where: { boardId_userId: { boardId, userId } } });
const roleOf = async (userId: string) => (await getBoardAccess(boardId, userId))?.role ?? null;

describe("invitar", () => {
  it("crea una invitación pendiente que aún no da acceso", async () => {
    expectOk(await inviteMember(boardId, a, "Editor"));
    expect(await membership(a)).toMatchObject({ role: "Editor", joinedAt: null, invitedById: owner });
    expect(await roleOf(a)).toBeNull();
    expect(await getPendingInvitations(a)).toMatchObject([{ boardId, title: "Compartido", role: "Editor" }]);
  });

  it("solo el propietario puede invitar; un editor o un desconocido reciben 'no encontrado'", async () => {
    await prisma.boardMembership.create({
      data: { boardId, userId: b, role: "Editor", joinedAt: new Date() },
    });
    for (const who of [b, stranger]) {
      signInAs(who);
      expectError(await inviteMember(boardId, a, "Viewer"), /Tablero no encontrado/);
    }
    expect(await membership(a)).toBeNull();
  });

  it("valida rol, usuario, duplicados, a uno mismo y bloqueos", async () => {
    expectError(await inviteMember(boardId, a, "Owner"), /Rol no válido/);
    expectError(await inviteMember(boardId, a, "editor"), /Rol no válido/);
    expectError(await inviteMember(boardId, owner, "Editor"), /propietario/);
    expectError(await inviteMember(boardId, "no-existe", "Editor"), /Usuario no encontrado/);

    expectOk(await inviteMember(boardId, a, "Editor"));
    expectError(await inviteMember(boardId, a, "Editor"), /invitación pendiente/);
    await prisma.boardMembership.update({
      where: { boardId_userId: { boardId, userId: a } },
      data: { joinedAt: new Date() },
    });
    expectError(await inviteMember(boardId, a, "Editor"), /Ya es miembro/);

    // Bloqueo en cualquiera de los dos sentidos: mismo mensaje
    for (const actionUserId of [owner, b]) {
      await prisma.friendship.deleteMany({ where: { OR: [{ userLowId: owner }, { userHighId: owner }] } });
      await prisma.friendship.create({
        data: { ...friendshipKey(owner, b), status: "blocked", actionUserId },
      });
      expectError(await inviteMember(boardId, b, "Viewer"), /No puedes invitar/);
    }
    expect(await membership(b)).toBeNull();
  });

  it(`no admite más de ${MAX_MEMBERS} entre miembros e invitaciones`, async () => {
    const extra = await createTestUsers(MAX_MEMBERS);
    await prisma.boardMembership.createMany({
      data: extra.users.map((u) => ({ boardId, userId: u.id })),
    });
    expectError(await inviteMember(boardId, a, "Editor"), /más de 50/);
    await extra.cleanup();
    signInAs(owner);
  });
});

describe("aceptar, rechazar y salir", () => {
  beforeEach(async () => {
    expectOk(await inviteMember(boardId, a, "Viewer"));
  });

  it("aceptar da acceso con el rol invitado", async () => {
    signInAs(a);
    expectOk(await acceptInvitation(boardId));
    expect(await roleOf(a)).toBe("viewer");
    expectError(await acceptInvitation(boardId), /Invitación no encontrada/); // ya no está pendiente
  });

  it("rechazar borra la invitación", async () => {
    signInAs(a);
    expectOk(await declineInvitation(boardId));
    expect(await membership(a)).toBeNull();
    expectError(await declineInvitation(boardId), /Invitación no encontrada/);
  });

  it("nadie puede aceptar o rechazar la invitación de otro", async () => {
    signInAs(b);
    expectError(await acceptInvitation(boardId), /Invitación no encontrada/);
    expectError(await declineInvitation(boardId), /Invitación no encontrada/);
    expect((await membership(a))?.joinedAt).toBeNull();
  });

  it("un miembro puede salir; una invitación pendiente, el propietario o un desconocido no", async () => {
    signInAs(a);
    expectError(await leaveBoard(boardId), /No eres miembro/); // pendiente: se rechaza, no se "sale"
    expectOk(await acceptInvitation(boardId));
    expectOk(await leaveBoard(boardId));
    expect(await roleOf(a)).toBeNull();

    signInAs(owner);
    expectError(await leaveBoard(boardId), /No eres miembro/);
    expect(await roleOf(owner)).toBe("owner");
    signInAs(stranger);
    expectError(await leaveBoard(boardId), /No eres miembro/);
  });
});

describe("gestionar miembros", () => {
  beforeEach(async () => {
    await prisma.boardMembership.createMany({
      data: [
        { boardId, userId: a, role: "Editor", joinedAt: new Date() },
        { boardId, userId: b, role: "Viewer" },
      ],
    });
  });

  it("el propietario cambia roles y se aplican al instante", async () => {
    expectOk(await changeMemberRole(boardId, a, "Viewer"));
    expect(await roleOf(a)).toBe("viewer");
    expectError(await changeMemberRole(boardId, a, "Admin"), /Rol no válido/);
    expectError(await changeMemberRole(boardId, stranger, "Editor"), /Miembro no encontrado/);
  });

  it("el propietario expulsa a un miembro o cancela una invitación", async () => {
    expectOk(await removeMember(boardId, a));
    expectOk(await removeMember(boardId, b));
    expect(await roleOf(a)).toBeNull();
    expect(await prisma.boardMembership.count({ where: { boardId } })).toBe(0);
    expectError(await removeMember(boardId, a), /Miembro no encontrado/);
  });

  it("un editor, un viewer o un desconocido no pueden gestionar miembros", async () => {
    for (const who of [a, stranger]) {
      signInAs(who);
      expectError(await changeMemberRole(boardId, b, "Editor"), /Tablero no encontrado/);
      expectError(await removeMember(boardId, b), /Tablero no encontrado/);
      expectError(await setBoardVisibility(boardId, "Workspace"), /Tablero no encontrado/);
      expectError(await createInviteLink(boardId, "Editor", 7), /Tablero no encontrado/);
    }
    expect(await membership(b)).toMatchObject({ role: "Viewer" });
  });

  it("getMembersData: el propietario ve pendientes y enlaces; los demás no", async () => {
    expectOk(await createInviteLink(boardId, "Editor", 7));
    const asOwner = await getMembersData(boardId, true);
    expect(asOwner.members.map((m) => m.id)).toEqual([a]);
    expect(asOwner.pending.map((m) => m.id)).toEqual([b]);
    expect(asOwner.links).toHaveLength(1);

    const asMember = await getMembersData(boardId, false);
    expect(asMember.members.map((m) => m.id)).toEqual([a]);
    expect(asMember.pending).toEqual([]);
    expect(asMember.links).toEqual([]);
    expect(JSON.stringify(asMember)).not.toContain("@");
  });
});

describe("visibilidad", () => {
  it("el propietario la cambia y se valida el valor", async () => {
    expectOk(await setBoardVisibility(boardId, "Workspace"));
    expect((await prisma.board.findUniqueOrThrow({ where: { id: boardId } })).visibility).toBe("Workspace");
    expectError(await setBoardVisibility(boardId, "Public"), /Visibilidad no válida/);
  });
});

describe("enlaces de invitación", () => {
  const create = async (role = "Editor", days = 7, maxUses?: number) =>
    expectOk(await createInviteLink(boardId, role, days, maxUses)).token;
  const invite = (token: string) =>
    prisma.boardInvite.findUniqueOrThrow({ where: { tokenHash: hashToken(token) } });
  const join = async (userId: string, token: string) => {
    signInAs(userId);
    return acceptInviteLink(token);
  };

  it("guarda solo el hash, nunca el token", async () => {
    const token = await create();
    const rows = await prisma.boardInvite.findMany({ where: { boardId } });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(token);
    expect(rows[0].tokenHash).toBe(hashToken(token));
  });

  it("valida rol, duración y límite", async () => {
    expectError(await createInviteLink(boardId, "Owner", 7), /Rol no válido/);
    expectError(await createInviteLink(boardId, "Editor", 365), /Duración no válida/);
    expectError(await createInviteLink(boardId, "Editor", 7, 0), /Límite/);
    expectError(await createInviteLink(boardId, "Editor", 7, 1.5), /Límite/);
  });

  it("unirse crea la membresía con el rol del enlace y cuenta un uso", async () => {
    const token = await create("Viewer");
    const result = expectOk(await join(a, token));
    expect(result.boardId).toBe(boardId);
    expect(await roleOf(a)).toBe("viewer");
    expect((await membership(a))?.invitedById).toBe(owner);
    expect((await invite(token)).uses).toBe(1);
  });

  it("es idempotente para miembros y propietario: no gasta usos", async () => {
    const token = await create("Editor", 7, 5);
    expectOk(await join(a, token));
    expectOk(await join(a, token));
    expectOk(await join(owner, token));
    expect((await invite(token)).uses).toBe(1);
    expect(await roleOf(owner)).toBe("owner");
  });

  it("un enlace nunca baja el rol de un miembro", async () => {
    await prisma.boardMembership.create({
      data: { boardId, userId: a, role: "Editor", joinedAt: new Date() },
    });
    expectOk(await join(a, await create("Viewer")));
    expect(await roleOf(a)).toBe("editor");
  });

  it("acepta una invitación pendiente con el rol más amplio", async () => {
    expectOk(await inviteMember(boardId, a, "Viewer"));
    expectOk(await join(a, await create("Editor")));
    expect(await roleOf(a)).toBe("editor");
    expect((await membership(a))?.joinedAt).not.toBeNull();
  });

  it("respeta el límite de usos, incluso con dos personas a la vez", async () => {
    const token = await create("Editor", 7, 1);
    signInAs(a);
    const [r1, r2] = await Promise.all([acceptInviteLink(token), acceptInviteLink(token)]);
    expect([r1.ok, r2.ok]).toEqual([true, true]); // la misma persona dos veces: idempotente
    expect((await invite(token)).uses).toBe(1);

    expectError(await join(b, token), /no es válido o ha caducado/);
    expect(await roleOf(b)).toBeNull();
  });

  it("dos personas distintas a la vez con un solo uso: entra una", async () => {
    const token = await create("Editor", 7, 1);
    const results = await Promise.all([join(b, token), join(c, token)]);
    // Cada join fija la sesión y llama a la acción sin esperar, así que cada una lee la suya
    expect(results.some((r) => r.ok)).toBe(true);
    expect(await prisma.boardMembership.count({ where: { boardId } })).toBe(1);
    expect((await prisma.boardInvite.findMany({ where: { boardId } }))[0].uses).toBe(1);
  });

  it("caducado, revocado, inexistente y bloqueado dan el mismo error", async () => {
    const expired = await create();
    await prisma.boardInvite.updateMany({ where: { boardId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expectError(await join(a, expired), /no es válido o ha caducado/);

    signInAs(owner);
    const revoked = await create();
    const row = await invite(revoked);
    expectOk(await revokeInviteLink(boardId, row.id));
    expectError(await join(a, revoked), /no es válido o ha caducado/);

    expectError(await join(a, "token-que-no-existe"), /no es válido o ha caducado/);

    signInAs(owner);
    const live = await create();
    await prisma.friendship.create({
      data: { ...friendshipKey(owner, a), status: "blocked", actionUserId: a },
    });
    expectError(await join(a, live), /no es válido o ha caducado/);
    expect(await membership(a)).toBeNull();
  });

  it("solo el propietario revoca, y un enlace revocado desaparece del panel", async () => {
    const token = await create();
    const row = await invite(token);
    signInAs(a);
    expectError(await revokeInviteLink(boardId, row.id), /Tablero no encontrado/);
    signInAs(owner);
    expectOk(await revokeInviteLink(boardId, row.id));
    expectError(await revokeInviteLink(boardId, row.id), /Enlace no encontrado/);
    expect((await getMembersData(boardId, true)).links).toEqual([]);
  });

  it("limita los intentos por usuario", async () => {
    signInAs(a);
    let blocked = false;
    for (let i = 0; i < 25 && !blocked; i++) {
      const result = await acceptInviteLink("token-que-no-existe");
      blocked = !result.ok && /Demasiados intentos/.test(result.error);
    }
    expect(blocked).toBe(true);
  });
});
