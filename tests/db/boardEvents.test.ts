/*
 * Eventos en vivo: qué acciones publican, el flujo SSE y la ruta /api/boards/:id/events.
 * `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

import { GET } from "@/app/api/boards/[id]/events/route";
import { updateBoard, updateBoardBackground } from "@/app/actions/boards";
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
import {
  archiveCard,
  createCard,
  deleteArchivedCard,
  deleteCard,
  reorderCard,
  restoreCard,
  setCardDone,
  updateCard,
} from "@/app/actions/cards";
import {
  createLabel,
  deleteLabel,
  reorderLabels,
  setCardLabel,
  setListLabel,
  updateLabel,
} from "@/app/actions/labels";
import {
  archiveList,
  createList,
  deleteArchivedList,
  deleteList,
  reorderList,
  restoreList,
  updateList,
} from "@/app/actions/lists";
import { getBoardBackgrounds } from "@/lib/boardBackgrounds";
import {
  createBoardEventStream,
  formatSseEvent,
  getLatestEventId,
  publishBoardEvent,
} from "@/lib/boardEvents";
import { createTestUsers, expectError, expectOk, fixtures, prisma, signInAs } from "./helpers";
import type { ActionResult } from "@/lib/actionResult";

let owner: string, editor: string, viewer: string, invitee: string, joiner: string, stranger: string;
let boardId: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(6);
  [owner, editor, viewer, invitee, joiner, stranger] = created.users.map((u) => u.id);
  cleanup = created.cleanup;
  boardId = (await fixtures.board(owner, "En vivo")).id;
  const joinedAt = new Date();
  await prisma.boardMembership.createMany({
    data: [
      { boardId, userId: editor, role: "Editor", joinedAt },
      { boardId, userId: viewer, role: "Viewer", joinedAt },
    ],
  });
});
afterAll(async () => {
  await cleanup?.();
});

const eventsAfter = (id: number) =>
  prisma.boardEvent.findMany({ where: { boardId, id: { gt: id } }, orderBy: { id: "asc" } });

describe("publishBoardEvent", () => {
  it("anota el tipo y el autor, y getLatestEventId devuelve el último", async () => {
    const before = await getLatestEventId(boardId);
    await publishBoardEvent(boardId, "cards", editor);
    expect(await getLatestEventId(boardId)).toBeGreaterThan(before);
    expect(await eventsAfter(before)).toMatchObject([{ type: "cards", actorId: editor }]);
  });

  it("un tablero sin eventos da 0", async () => {
    const empty = await fixtures.board(owner);
    expect(await getLatestEventId(empty.id)).toBe(0);
  });

  it("nunca lanza: si falla solo lo registra", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(publishBoardEvent("no-existe", "cards", editor)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("los eventos se borran con el tablero", async () => {
    const temp = await fixtures.board(owner);
    await publishBoardEvent(temp.id, "board", owner);
    await prisma.board.delete({ where: { id: temp.id } });
    expect(await prisma.boardEvent.count({ where: { boardId: temp.id } })).toBe(0);
  });
});

describe("las acciones publican un evento", () => {
  type Step = [label: string, user: string, run: () => Promise<ActionResult<unknown>>, type: string];
  const ctx: Record<string, string> = {};

  it("una acción, un evento, con su tipo y su autor", async () => {
    ctx.l1 = (await fixtures.list(boardId, 0)).id;
    ctx.l2 = (await fixtures.list(boardId, 1)).id;
    ctx.c1 = (await fixtures.card(ctx.l1)).id;
    const bg = (await getBoardBackgrounds())[0];

    const steps: Step[] = [
      // Editor: contenido
      ["createList", editor, () => createList(boardId, "L3"), "lists"],
      ["updateList", editor, () => updateList(ctx.l1, "x"), "lists"],
      ["reorderList", editor, () => reorderList(ctx.l1, 1), "lists"],
      ["createCard", editor, () => createCard(ctx.l1, "c2", ""), "cards"],
      ["updateCard", editor, () => updateCard(ctx.c1, "x", ""), "cards"],
      ["setCardDone", editor, () => setCardDone(ctx.c1, true), "cards"],
      ["reorderCard", editor, () => reorderCard(ctx.c1, ctx.l2, 0), "cards"],
      ["archiveCard", editor, () => archiveCard(ctx.c1), "cards"],
      ["restoreCard", editor, () => restoreCard(ctx.c1), "cards"],
      ["archiveCard (2)", editor, () => archiveCard(ctx.c1), "cards"],
      ["deleteArchivedCard", editor, () => deleteArchivedCard(ctx.c1), "cards"],
      ["deleteCard", editor, async () => deleteCard((await prisma.card.findFirstOrThrow({ where: { list: { boardId } } })).id), "cards"],
      ["createLabel", editor, async () => {
        const result = await createLabel(boardId, "bug", "pine");
        if (result.ok) ctx.label = result.data.id;
        return result;
      }, "labels"],
      ["updateLabel", editor, () => updateLabel(ctx.label, "otra", "amber"), "labels"],
      ["setListLabel", editor, () => setListLabel(ctx.l1, ctx.label, true), "labels"],
      ["setCardLabel", editor, async () => {
        ctx.c2 = (await fixtures.card(ctx.l1)).id;
        return setCardLabel(ctx.c2, ctx.label, true);
      }, "labels"],
      ["reorderLabels", editor, () => reorderLabels(boardId, [ctx.label]), "labels"],
      ["deleteLabel", editor, () => deleteLabel(ctx.label), "labels"],
      ["archiveList", editor, () => archiveList(ctx.l2), "lists"],
      ["restoreList", editor, () => restoreList(ctx.l2), "lists"],
      ["archiveList (2)", editor, () => archiveList(ctx.l2), "lists"],
      ["deleteArchivedList", editor, () => deleteArchivedList(ctx.l2), "lists"],
      ["deleteList", editor, () => deleteList(ctx.l1), "lists"],
      ["updateBoardBackground", editor, () => updateBoardBackground(boardId, bg), "board"],
      // Propietario
      ["updateBoard", owner, () => updateBoard(boardId, "Nuevo título"), "board"],
      ["setBoardVisibility", owner, () => setBoardVisibility(boardId, "Workspace"), "board"],
      ["inviteMember", owner, () => inviteMember(boardId, invitee, "Editor"), "members"],
      ["changeMemberRole", owner, () => changeMemberRole(boardId, invitee, "Viewer"), "members"],
      ["acceptInvitation", invitee, () => acceptInvitation(boardId), "members"],
      ["leaveBoard", invitee, () => leaveBoard(boardId), "members"],
      ["inviteMember (2)", owner, () => inviteMember(boardId, invitee, "Editor"), "members"],
      ["declineInvitation", invitee, () => declineInvitation(boardId), "members"],
      ["inviteMember (3)", owner, () => inviteMember(boardId, invitee, "Editor"), "members"],
      ["removeMember", owner, () => removeMember(boardId, invitee), "members"],
    ];

    for (const [label, user, run, type] of steps) {
      const before = await getLatestEventId(boardId);
      signInAs(user);
      expectOk(await run());
      const events = await eventsAfter(before);
      expect(events.map((e) => [e.type, e.actorId]), label).toEqual([[type, user]]);
    }
  });

  it("unirse con un enlace publica 'members'; crear y revocar enlaces no publica nada", async () => {
    signInAs(owner);
    const before = await getLatestEventId(boardId);
    const link = expectOk(await createInviteLink(boardId, "Viewer", 7));
    const row = await prisma.boardInvite.findFirstOrThrow({ where: { boardId } });
    expectOk(await revokeInviteLink(boardId, row.id));
    expect(await eventsAfter(before)).toEqual([]);

    const live = expectOk(await createInviteLink(boardId, "Viewer", 7)).token;
    signInAs(joiner);
    expectOk(await acceptInviteLink(live));
    expect((await eventsAfter(before)).map((e) => [e.type, e.actorId])).toEqual([["members", joiner]]);
    expect(link.token).not.toBe(live);
  });

  it("lo que falla o no cambia nada no publica", async () => {
    const before = await getLatestEventId(boardId);
    // Sin permiso
    signInAs(viewer);
    expectError(await createList(boardId, "x"), /permiso/);
    expectError(await updateBoardBackground(boardId, (await getBoardBackgrounds())[0]), /permiso/);
    signInAs(stranger);
    expectError(await createList(boardId, "x"), /no encontrado/i);
    expectError(await acceptInvitation(boardId), /no encontrada/i);
    // Un editor no gestiona miembros
    signInAs(editor);
    expectError(await inviteMember(boardId, invitee, "Editor"), /no encontrado/i);
    // Datos inválidos
    expectError(await createList(boardId, "  "), /requerido/);
    // Archivar algo ya archivado no cambia nada
    const list = await fixtures.list(boardId, 9);
    const card = await fixtures.card(list.id);
    expectOk(await archiveCard(card.id));
    const afterFirst = await getLatestEventId(boardId);
    expectOk(await archiveCard(card.id));
    expect(await getLatestEventId(boardId)).toBe(afterFirst);

    const events = await eventsAfter(before);
    expect(events.map((e) => e.type)).toEqual(["cards"]); // solo el primer archivado
  });

  it("mover una tarjeta a otro tablero avisa a los dos", async () => {
    const other = await fixtures.board(owner, "Otro");
    const otherList = await fixtures.list(other.id);
    await prisma.boardMembership.create({
      data: { boardId: other.id, userId: editor, role: "Editor", joinedAt: new Date() },
    });
    const list = await fixtures.list(boardId, 10);
    const card = await fixtures.card(list.id);
    signInAs(editor);
    const [a, b] = [await getLatestEventId(boardId), await getLatestEventId(other.id)];
    expectOk(await reorderCard(card.id, otherList.id, 0));
    expect(await prisma.boardEvent.count({ where: { boardId, id: { gt: a } } })).toBe(1);
    expect(await prisma.boardEvent.count({ where: { boardId: other.id, id: { gt: b } } })).toBe(1);
  });
});

// ───────────────────────── Flujo SSE ─────────────────────────

interface SseMessage {
  id?: number;
  event?: string;
  data?: unknown;
  comment?: string;
}

function parseSse(raw: string): SseMessage[] {
  return raw
    .split("\n\n")
    .filter(Boolean)
    .map((block) => {
      const message: SseMessage = {};
      for (const line of block.split("\n")) {
        if (line.startsWith(":")) message.comment = line.slice(1).trim();
        else if (line.startsWith("id: ")) message.id = Number(line.slice(4));
        else if (line.startsWith("event: ")) message.event = line.slice(7);
        else if (line.startsWith("data: ")) message.data = JSON.parse(line.slice(6));
      }
      return message;
    });
}

/** Lee el flujo hasta que `until` se cumple o se cierra; falla si tarda demasiado. */
async function readStream(
  body: ReadableStream<Uint8Array>,
  until: (messages: SseMessage[]) => boolean,
  timeoutMs = 4000
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let raw = "";
  let closed = false;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), deadline - Date.now()));
    const chunk = await Promise.race([reader.read(), timeout]);
    if (chunk === null) break;
    if (chunk.done) {
      closed = true;
      break;
    }
    raw += decoder.decode(chunk.value);
    if (until(parseSse(raw.replace(/^retry: \d+\n/, "")))) break;
  }
  await reader.cancel().catch(() => {});
  return { raw, messages: parseSse(raw.replace(/^retry: \d+\n/, "")), closed };
}

const fast = { pollMs: 20, accessCheckMs: 60, heartbeatMs: 80, maxMs: 2000 };

describe("formatSseEvent", () => {
  it("con y sin id", () => {
    expect(formatSseEvent(7, "board", { a: 1 })).toBe('id: 7\nevent: board\ndata: {"a":1}\n\n');
    expect(formatSseEvent(null, "revoked", {})).toBe("event: revoked\ndata: {}\n\n");
  });
});

describe("createBoardEventStream", () => {
  it("empieza con 'ready' (el cursor) y envía los eventos nuevos, en orden y solo una vez", async () => {
    const cursor = await getLatestEventId(boardId);
    const controller = new AbortController();
    const stream = createBoardEventStream({ boardId, userId: editor, after: cursor, signal: controller.signal, ...fast });
    await publishBoardEvent(boardId, "lists", owner);
    await publishBoardEvent(boardId, "cards", owner);

    const { messages } = await readStream(stream, (m) => m.filter((x) => x.event === "board").length >= 2);
    controller.abort();
    expect(messages[0]).toEqual({ id: cursor, event: "ready", data: {} });
    const boards = messages.filter((m) => m.event === "board");
    expect(boards.map((m) => (m.data as { type: string }).type)).toEqual(["lists", "cards"]);
    expect(boards[0].data).toEqual({ type: "lists", actorId: owner });
    expect(boards[1].id!).toBeGreaterThan(boards[0].id!);
  });

  it("retoma desde un cursor: no repite lo anterior", async () => {
    await publishBoardEvent(boardId, "lists", owner);
    const mid = await getLatestEventId(boardId);
    await publishBoardEvent(boardId, "cards", owner);
    const controller = new AbortController();
    const stream = createBoardEventStream({ boardId, userId: editor, after: mid, signal: controller.signal, ...fast });
    const { messages } = await readStream(stream, (m) => m.some((x) => x.event === "board"));
    controller.abort();
    expect(messages.filter((m) => m.event === "board")).toMatchObject([{ data: { type: "cards" } }]);
  });

  it("no mezcla eventos de otros tableros", async () => {
    const other = await fixtures.board(owner, "Ajeno");
    const cursor = await getLatestEventId(boardId);
    const controller = new AbortController();
    const stream = createBoardEventStream({ boardId, userId: editor, after: cursor, signal: controller.signal, ...fast });
    await publishBoardEvent(other.id, "cards", owner);
    await publishBoardEvent(boardId, "labels", owner);
    const { messages } = await readStream(stream, (m) => m.some((x) => x.event === "board"));
    controller.abort();
    expect(messages.filter((m) => m.event === "board")).toMatchObject([{ data: { type: "labels" } }]);
  });

  it("si el usuario pierde el acceso envía 'revoked' y se cierra", async () => {
    await prisma.boardMembership.create({
      data: { boardId, userId: stranger, role: "Viewer", joinedAt: new Date() },
    });
    const controller = new AbortController();
    const stream = createBoardEventStream({
      boardId,
      userId: stranger,
      after: await getLatestEventId(boardId),
      signal: controller.signal,
      ...fast,
    });
    // Las promesas de Prisma son perezosas: hay que esperarlas para que se ejecuten
    setTimeout(async () => {
      await prisma.boardMembership.deleteMany({ where: { boardId, userId: stranger } });
    }, 100);
    const { messages, closed } = await readStream(stream, () => false);
    const events = messages.filter((m) => !m.comment);
    expect(events.map((m) => m.event)).toEqual(["ready", "revoked"]);
    expect(events[1].id).toBeUndefined();
    expect(closed).toBe(true);
  });

  it("manda un comentario de latido si no hay actividad", async () => {
    const controller = new AbortController();
    const stream = createBoardEventStream({
      boardId,
      userId: editor,
      after: await getLatestEventId(boardId),
      signal: controller.signal,
      ...fast,
    });
    const { raw } = await readStream(stream, (m) => m.some((x) => x.comment === "ping"));
    controller.abort();
    expect(raw).toContain(": ping");
  });

  it("se cierra solo al llegar a la duración máxima y al abortar la petición", async () => {
    const after = await getLatestEventId(boardId);
    const short = createBoardEventStream({
      boardId, userId: editor, after, signal: new AbortController().signal, ...fast, maxMs: 150,
    });
    expect((await readStream(short, () => false)).closed).toBe(true);

    const controller = new AbortController();
    const aborted = createBoardEventStream({ boardId, userId: editor, after, signal: controller.signal, ...fast });
    setTimeout(() => controller.abort(), 80);
    expect((await readStream(aborted, () => false)).closed).toBe(true);
  });
});

// ───────────────────────── Ruta ─────────────────────────

describe("GET /api/boards/:id/events", () => {
  const call = (id: string, init?: { after?: string; lastEventId?: string; signal?: AbortSignal }) =>
    GET(
      new Request(`http://localhost/api/boards/${id}/events${init?.after ? `?after=${init.after}` : ""}`, {
        headers: init?.lastEventId ? { "Last-Event-ID": init.lastEventId } : {},
        signal: init?.signal,
      }),
      { params: Promise.resolve({ id }) }
    );

  it("sin sesión da 401; sin acceso, 404 (igual que un tablero inexistente)", async () => {
    signInAs("");
    expect((await call(boardId)).status).toBe(401);
    signInAs(stranger); // ya no es miembro: lo quitó el test anterior
    expect((await call(boardId)).status).toBe(404);
    signInAs(owner);
    expect((await call("00000000-0000-0000-0000-000000000000")).status).toBe(404);
  });

  it("propietario, miembros y quien ve el tablero por Workspace pueden escuchar", async () => {
    for (const user of [owner, editor, viewer]) {
      signInAs(user);
      const controller = new AbortController();
      const response = await call(boardId, { signal: controller.signal });
      expect(response.status).toBe(200);
      controller.abort();
    }
    // Workspace: un amigo del propietario que no es miembro
    const [friend] = (await createTestUsers(1)).users;
    const { friendshipKey } = await import("@/lib/friendship");
    await prisma.friendship.create({
      data: { ...friendshipKey(owner, friend.id), status: "Accepted", actionUserId: owner },
    });
    await prisma.board.update({ where: { id: boardId }, data: { visibility: "Workspace" } });
    signInAs(friend.id);
    const controller = new AbortController();
    expect((await call(boardId, { signal: controller.signal })).status).toBe(200);
    controller.abort();
    await prisma.user.delete({ where: { id: friend.id } });
  });

  it("cabeceras de SSE y primer evento 'ready'", async () => {
    signInAs(editor);
    const controller = new AbortController();
    const response = await call(boardId, { after: "5", signal: controller.signal });
    expect(response.headers.get("content-type")).toMatch(/^text\/event-stream/);
    expect(response.headers.get("cache-control")).toContain("no-cache");
    const { messages } = await readStream(response.body!, (m) => m.length >= 1);
    controller.abort();
    expect(messages[0]).toEqual({ id: 5, event: "ready", data: {} });
  });

  it("el cursor sale de Last-Event-ID, si no de ?after y, si no, del último evento", async () => {
    signInAs(editor);
    const latest = await getLatestEventId(boardId);
    const ready = async (init?: Parameters<typeof call>[1]) => {
      const controller = new AbortController();
      const response = await call(boardId, { ...init, signal: controller.signal });
      const { messages } = await readStream(response.body!, (m) => m.length >= 1);
      controller.abort();
      return messages[0].id;
    };
    expect(await ready({ lastEventId: "3", after: "5" })).toBe(3);
    expect(await ready({ after: "5" })).toBe(5);
    expect(await ready()).toBe(latest);
    // Valores inválidos se ignoran
    expect(await ready({ after: "abc" })).toBe(latest);
    expect(await ready({ after: "-1" })).toBe(latest);
    expect(await ready({ lastEventId: "99999999999" })).toBe(latest);
  });
});
