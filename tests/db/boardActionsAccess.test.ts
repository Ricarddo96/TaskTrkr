/*
 * Roles en las Server Actions: qué puede hacer cada rol y que un desconocido no pueda nada.
 * `npm run test:db`
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/authUser", async () => (await import("./helpers")).authModule);
vi.mock("next/cache", async () => (await import("./helpers")).cacheModule);

import { deleteBoard, updateBoard, updateBoardBackground } from "@/app/actions/boards";
import {
  archiveCard,
  createCard,
  deleteArchivedCard,
  deleteCard,
  reorderCard,
  setCardDone,
  updateCard,
} from "@/app/actions/cards";
import { createLabel, deleteLabel, setCardLabel, setListLabel } from "@/app/actions/labels";
import { archiveList, createList, deleteList, reorderList, updateList } from "@/app/actions/lists";
import { createUserLabel, setBoardLabel } from "@/app/actions/userLabels";
import { getBoardBackgrounds } from "@/lib/boardBackgrounds";
import { createTestUsers, expectError, expectOk, fixtures, prisma, signInAs } from "./helpers";

let owner: string, editor: string, viewer: string, pending: string, stranger: string;
let boardId: string, listId: string, listId2: string, cardId: string, labelId: string;
let cleanup: () => Promise<void>;

beforeAll(async () => {
  const created = await createTestUsers(5);
  [owner, editor, viewer, pending, stranger] = created.users.map((u) => u.id);
  cleanup = created.cleanup;

  boardId = (await fixtures.board(owner)).id;
  listId = (await fixtures.list(boardId, 0)).id;
  listId2 = (await fixtures.list(boardId, 1)).id;
  cardId = (await fixtures.card(listId)).id;
  labelId = (await prisma.label.create({ data: { boardId, color: "green" } })).id;

  const joinedAt = new Date();
  await prisma.boardMembership.createMany({
    data: [
      { boardId, userId: editor, role: "Editor", joinedAt },
      { boardId, userId: viewer, role: "Viewer", joinedAt },
      { boardId, userId: pending, role: "Editor" },
    ],
  });
});
afterAll(async () => {
  await cleanup?.();
});

const DENIED = /permiso/;
const NOT_FOUND = /no encontrad/i;

/** Todo lo que cambia el contenido del tablero, con un id que existe de verdad. */
const editorActions = () => [
  ["createList", () => createList(boardId, "x")],
  ["updateList", () => updateList(listId, "x")],
  ["reorderList", () => reorderList(listId, 1)],
  ["archiveList", () => archiveList(listId2)],
  ["deleteList", () => deleteList(listId2)],
  ["createCard", () => createCard(listId, "x", "")],
  ["updateCard", () => updateCard(cardId, "x", "")],
  ["setCardDone", () => setCardDone(cardId, true)],
  ["archiveCard", () => archiveCard(cardId)],
  ["deleteCard", () => deleteCard(cardId)],
  ["deleteArchivedCard", () => deleteArchivedCard(cardId)],
  ["reorderCard", () => reorderCard(cardId, listId2, 0)],
  ["createLabel", () => createLabel(boardId, "x", "pine")],
  ["deleteLabel", () => deleteLabel(labelId)],
  ["setCardLabel", () => setCardLabel(cardId, labelId, true)],
  ["setListLabel", () => setListLabel(listId, labelId, true)],
  ["updateBoardBackground", async () => updateBoardBackground(boardId, (await getBoardBackgrounds())[0])],
] as const;

describe("viewer", () => {
  it("no puede cambiar nada del tablero", async () => {
    signInAs(viewer);
    for (const [name, run] of editorActions()) {
      const result = await run();
      expectError(result, DENIED);
      expect(result.ok, name).toBe(false);
    }
    expectError(await updateBoard(boardId, "x"), NOT_FOUND);
    expectError(await deleteBoard(boardId), NOT_FOUND);
  });

  it("no ha cambiado ningún dato", async () => {
    expect(await prisma.list.count({ where: { boardId } })).toBe(2);
    expect(await prisma.card.count({ where: { list: { boardId } } })).toBe(1);
    expect(await prisma.label.count({ where: { boardId } })).toBe(1);
    expect((await prisma.board.findUniqueOrThrow({ where: { id: boardId } })).title).toBe("B");
  });

  it("sí puede etiquetar el tablero con sus propias etiquetas personales", async () => {
    signInAs(viewer);
    const label = expectOk(await createUserLabel("mía", "pine", boardId));
    expect(await prisma.boardUserLabel.count({ where: { boardId, labelId: label.id } })).toBe(1);
    expectOk(await setBoardLabel(boardId, label.id, false));
    expect(await prisma.boardUserLabel.count({ where: { boardId } })).toBe(0);
  });
});

describe("sin acceso (desconocido o invitación pendiente)", () => {
  it.each([
    ["desconocido", () => stranger],
    ["invitación pendiente", () => pending],
  ])("%s: todo da 'no encontrado'", async (_label, who) => {
    signInAs(who());
    for (const [, run] of editorActions()) expectError(await run(), NOT_FOUND);
    expectError(await updateBoard(boardId, "x"), NOT_FOUND);
    expectError(await deleteBoard(boardId), NOT_FOUND);
    expectError(await createUserLabel("x", "pine", boardId), NOT_FOUND);
    expect(await prisma.list.count({ where: { boardId } })).toBe(2);
  });
});

describe("editor", () => {
  it("puede trabajar con el contenido del tablero", async () => {
    signInAs(editor);
    expectOk(await createList(boardId, "L3"));
    expectOk(await updateList(listId, "Renombrada"));
    expectOk(await reorderList(listId, 1));
    expectOk(await createCard(listId, "C2", "d"));
    expectOk(await updateCard(cardId, "C1b", ""));
    expectOk(await reorderCard(cardId, listId2, 0));
    expectOk(await setCardDone(cardId, true));
    const label = expectOk(await createLabel(boardId, "bug", "pine", { kind: "card", id: cardId }));
    expectOk(await setListLabel(listId, label.id, true));
    expectOk(await setCardLabel(cardId, label.id, false));
    expectOk(await archiveCard(cardId));
    expectOk(await deleteArchivedCard(cardId));
    expectOk(await deleteLabel(label.id));
    expectOk(await archiveList(listId2));
    expectOk(await deleteList(listId2));
    expectOk(await updateBoardBackground(boardId, (await getBoardBackgrounds())[0]));
  });

  it("no puede renombrar ni borrar el tablero", async () => {
    signInAs(editor);
    expectError(await updateBoard(boardId, "x"), NOT_FOUND);
    expectError(await deleteBoard(boardId), NOT_FOUND);
    expect(await prisma.board.count({ where: { id: boardId } })).toBe(1);
  });

  it("no puede mover una tarjeta a una lista de un tablero que no puede editar", async () => {
    const foreign = await fixtures.board(stranger);
    const foreignList = await fixtures.list(foreign.id);
    const card = await fixtures.card(listId);
    signInAs(editor);
    expectError(await reorderCard(card.id, foreignList.id, 0), NOT_FOUND);
    // ni siendo solo viewer en el tablero de destino
    await prisma.boardMembership.create({
      data: { boardId: foreign.id, userId: editor, role: "Viewer", joinedAt: new Date() },
    });
    expectError(await reorderCard(card.id, foreignList.id, 0), DENIED);
    expect((await prisma.card.findUniqueOrThrow({ where: { id: card.id } })).listId).toBe(listId);
  });
});

describe("propietario", () => {
  it("puede renombrar y borrar el tablero", async () => {
    signInAs(owner);
    expectOk(await updateBoard(boardId, "Nuevo"));
    expectOk(await deleteBoard(boardId));
    expect(await prisma.board.count({ where: { id: boardId } })).toBe(0);
  });
});
