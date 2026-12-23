import type { ActionResult } from "@/lib/actionResult";

/*
 * Stubs de las Server Actions para los tests de interfaz. Cada test decide qué devuelven
 * (`impl`) y comprueba con qué se llamaron (`calls`).
 *
 * Uso en un test (vi.mock se eleva al principio del archivo):
 *   vi.mock("@/app/actions/labels", async () => (await import("./helpers/actions")).stubs.labels);
 */

type AnyAction = (...args: unknown[]) => Promise<ActionResult<unknown>>;

export const calls: Array<[name: string, args: unknown[]]> = [];
export const impl: Record<string, AnyAction> = {};

export function resetActions() {
  calls.length = 0;
  for (const key of Object.keys(impl)) delete impl[key];
}

/** Llamadas a una acción concreta (solo los argumentos). */
export const callsTo = (name: string) => calls.filter(([n]) => n === name).map(([, args]) => args);

function stubModule(names: string[]) {
  return Object.fromEntries(
    names.map((name) => [
      name,
      (...args: unknown[]) => {
        calls.push([name, args]);
        return impl[name] ? impl[name](...args) : Promise.resolve({ ok: true, data: undefined });
      },
    ])
  );
}

export const stubs = {
  friendship: stubModule(["searchUserByEmail", "sendFriendRequest", "acceptFriendRequest", "rejectFriendRequest", "cancelFriendRequest", "removeFriend", "blockUser", "unblockUser"]),
  labels: stubModule(["createLabel", "updateLabel", "deleteLabel", "reorderLabels", "setCardLabel", "setListLabel"]),
  userLabels: stubModule(["createUserLabel", "updateUserLabel", "deleteUserLabel", "reorderUserLabels", "setBoardLabel"]),
  cards: stubModule(["createCard", "updateCard", "deleteCard", "reorderCard", "setCardDone", "archiveCard", "restoreCard", "deleteArchivedCard"]),
  lists: stubModule(["createList", "updateList", "deleteList", "reorderList", "archiveList", "restoreList", "deleteArchivedList"]),
  boardMembers: stubModule(["inviteMember", "changeMemberRole", "removeMember", "setBoardVisibility", "createInviteLink", "revokeInviteLink", "acceptInvitation", "declineInvitation", "leaveBoard", "acceptInviteLink"]),
  boards: stubModule(["createBoard", "updateBoard", "updateBoardBackground", "deleteBoard", "reorderBoards"]),
};

export const router = {
  refresh: () => calls.push(["router.refresh", []]),
  push: (href: string) => calls.push(["router.push", [href]]),
  replace() {},
  back() {},
  prefetch() {},
};

export const navigationModule = {
  useRouter: () => router,
  usePathname: () => "/boards",
  useSearchParams: () => new URLSearchParams(),
  redirect() {},
  notFound() {},
};
