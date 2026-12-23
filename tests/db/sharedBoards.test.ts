/*
 * «Compartidos conmigo» (/boards): qué tableros ajenos aparecen y con qué rol.
 * `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { friendshipKey } from "@/lib/friendship";
import { getSharedBoards } from "@/lib/sharedBoards";
import { createTestUsers, fixtures, prisma } from "./helpers";

let owner: string, me: string, other: string;
let cleanup: () => Promise<void>;
const ids: Record<string, string> = {};

beforeAll(async () => {
  const created = await createTestUsers(3);
  [owner, me, other] = created.users.map((u) => u.id);
  cleanup = created.cleanup;
  await prisma.user.update({ where: { id: owner }, data: { name: "Dueña" } });

  const make = async (key: string, ownerId: string, title: string) =>
    (ids[key] = (await fixtures.board(ownerId, title)).id);
  const joinedAt = new Date();

  await make("own", me, "A propio");
  await make("editor", owner, "B editor");
  await make("viewer", owner, "C viewer");
  await make("pending", owner, "D pendiente");
  await make("workspace", owner, "E workspace");
  await make("private", owner, "F privado");
  await make("others", other, "G de otro");
  await prisma.boardMembership.createMany({
    data: [
      { boardId: ids.editor, userId: me, role: "Editor", joinedAt },
      { boardId: ids.viewer, userId: me, role: "Viewer", joinedAt },
      { boardId: ids.pending, userId: me, role: "Editor" },
      { boardId: ids.workspace, userId: other, role: "Editor", joinedAt },
    ],
  });
  await prisma.board.update({ where: { id: ids.workspace }, data: { visibility: "Workspace" } });
  await prisma.friendship.create({
    data: { ...friendshipKey(owner, me), status: "Accepted", actionUserId: owner },
  });
});
afterAll(async () => {
  await cleanup?.();
});

describe("getSharedBoards", () => {
  it("incluye miembros que aceptaron y Workspace de amigos, con su rol", async () => {
    const shared = await getSharedBoards(me);
    expect(shared.map((b) => [b.title, b.role])).toEqual([
      ["B editor", "editor"],
      ["C viewer", "viewer"],
      ["E workspace", "viewer"],
    ]);
    expect(shared.every((b) => b.ownerName === "Dueña")).toBe(true);
  });

  it("excluye los propios, las invitaciones pendientes, los privados y los de otros", async () => {
    const titles = (await getSharedBoards(me)).map((b) => b.title);
    for (const excluded of ["A propio", "D pendiente", "F privado", "G de otro"]) {
      expect(titles).not.toContain(excluded);
    }
  });

  it("no expone el email del propietario", async () => {
    expect(JSON.stringify(await getSharedBoards(me))).not.toContain("@");
  });

  it("al dejar de ser amigos desaparece el Workspace, pero no la membresía", async () => {
    await prisma.friendship.deleteMany({ where: { userLowId: friendshipKey(owner, me).userLowId } });
    expect((await getSharedBoards(me)).map((b) => b.title)).toEqual(["B editor", "C viewer"]);
  });

  it("un miembro con rol propio en un Workspace conserva su rol", async () => {
    const shared = await getSharedBoards(other);
    expect(shared.map((b) => [b.title, b.role])).toEqual([["E workspace", "editor"]]);
  });
});
