# Bug report: cards moved to another list are not saved

| | |
| :--- | :--- |
| **Status** | Fixed in the working tree on 2026-12-17. Not committed or deployed |
| **Severity** | High: silent loss of user changes |
| **Affected** | Card drag and drop in `/boards/[id]` |
| **Introduced** | `474becb` "Ready for deploy" (2026-02-20), the earliest commit containing this code |
| **Migration needed** | No |

## Summary

When a card was dragged to another list, the screen showed it there, but often no request reached the server. On reload the card was back in its old list. No error was shown or logged.

In an automated test of 189 different cross-list drags, **68 (36%) were not saved**.

## Impact

- Any user moving cards between lists could lose the move, and would only find out after a reload.
- Lost moves cannot be recovered, because they were never sent to the server.
- No card was deleted or exposed to another user by this bug. Only its list and position were wrong.

## How to reproduce (before the fix)

1. Open a board with two lists that have a few cards each.
2. Drag a card onto a card in the other list and pause briefly.
3. Release. The card appears in the new list and no POST request is sent.
4. Reload. The card is back in the first list.

## Root cause

`handleCardDragEnd` used `active.data.current.listId` as the list the drag started in. It is not:

1. While dragging, `handleDragOver` moves the card into the hovered list, so that the user sees a preview.
2. React renders the card in that list, and `useSortable` updates its `data.listId` to the new list.
3. On release, the source list therefore equals the target list.
4. The card is usually over its own preview, so this guard returns before saving:

```ts
const sourceListId = active.data.current?.listId; // already the destination
// ...
if (cardId === overId && sourceListId === targetListId) return; // never saved
```

When the pointer was over something else on release, the code took the "same list" branch. That branch saved only if the index happened to change, which is why the bug looked intermittent.

## Related defects in the same path

Fixing only that guard would still have left moves lost or misplaced.

| # | Defect | Effect | Fix |
| :-- | :--- | :--- | :--- |
| 1 | Origin read from mutable drag data | Cross-list moves not saved | Record the origin in `handleDragStart` and compare with it on release |
| 2 | No `onDragCancel` handler | Escape or an interrupted drag left an unsaved move on screen | Put the card back at its origin |
| 3 | Rollback snapshot taken after the preview had moved the card | A failed save could not restore the original position | Roll back to the recorded origin |
| 4 | Failure of an older move was ignored if a newer one existed | A failed move stayed on screen | Reload the board data from the server |
| 5 | Gaps between cards resolved to the whole list | A card dropped between two cards jumped to the end | Resolve gaps to the nearest card |
| 6 | Server treated a screen index as an `order` value | After a card was deleted, moves, **including within one list**, were saved in the wrong place or not at all | Insert by position and renumber the target list |
| 7 | Equal `order` values had no tie-break | Screen index and server index could differ | Share one sort order between the page and the action |
| 8 | Router cache kept the board as first loaded | Once moves were saved, Back showed the old positions | Clear that cache when leaving a board with moved cards |

## The fix

**`app/components/boards/BoardWithDragDrop.tsx`**

- `dragOriginRef` stores the list and index at drag start.
- `handleCardDragEnd` has one path for both kinds of move: compute the destination, show it, and save it if it differs from the origin.
- `handleDragCancel` and the failure rollback return the card to its origin.
- The collision detection maps gaps between cards to a card.
- On leaving a board with moved cards, `router.refresh()` clears the Back/Forward cache.

**`app/actions/cards.ts`, `reorderCard`**

- Locks the board row, so simultaneous moves to it do not overwrite each other's positions.
- Re-reads the card inside the transaction.
- Inserts by position and renumbers the target list in one query. Existing gaps and duplicate values in a list are repaired the next time a card is moved into or within it.
- The ownership checks on both the card and the target list are unchanged.
- It still does not call `revalidatePath`, so a slow response cannot overwrite a newer drag.

**`lib/cardOrder.ts`** (new) holds the sort order used by the board page and by `reorderCard`.

## Verification

Tests ran in Chrome against production builds and a disposable PostgreSQL 16 database. For each drag, four states had to agree: preview before release, screen after release, database, and screen after reload.

### Drag matrix: every card, to every list and drop zone, on a 3/3/2 board, plus 5 special layouts

| Drop | Drags | Not saved before | Jumped on drop before | Failures after |
| :--- | --: | --: | --: | --: |
| Other list, upper part of a card | 42 | 6 | 0 | 0 |
| Other list, center of a card | 45 | 9 | 0 | 0 |
| Other list, lower part of a card | 42 | 8 | 0 | 0 |
| Other list, gap between or above cards | 42 | 32 | 9 | 0 |
| Other list, bottom | 17 | 12 | 0 | 0 |
| Other list, empty | 1 | 1 | 0 | 0 |
| Same list, all drop zones | 64 | 0 | 14 | 0 |
| **Total** | **253** | **68** | **23** | **0** |

### Other checks

| Check | Result |
| :--- | :--- |
| Escape, click without moving, out and back in one drag | Pass |
| Failed save, and first of two quick saves failing | Pass |
| Gaps, duplicates and archived cards in `order` | Pass |
| 300-card list | Pass |
| Two tabs moving cards at the same time | Pass |
| Back, Forward, and leaving while a save is pending | Pass |
| Tampered request targeting another user's list | Rejected |
| Existing behavior suite, production and dev | 105/105 in both |
| TypeScript and production build | Pass |
| ESLint | No new errors (5 existing) |

Not tested: Firefox, Safari, physical touch devices, and a connection pooler in front of PostgreSQL.

## Still open

These were found during testing and reproduced. They are separate bugs and are **not fixed** by this change.

### A. Lists cannot be reordered reliably after one is deleted (high)

`deleteList` leaves a gap in `order`, and `reorderList` (`app/actions/lists.ts`) treats the screen index as an `order` value, as in defect 6.

- **Reproduce:** with lists A, B, C, D, delete B, then drag A onto C. A snaps back.
- **Suggested fix:** insert by position and renumber, as `reorderCard` now does.

### B. Cards cannot be dragged by touch (high on mobile)

The board uses only `PointerSensor`, and cards have no `touch-action`, so the browser takes the gesture for scrolling.

- **Reproduce:** with touch emulation on a phone-sized screen, drag a card to another list. It does not move.
- **Suggested fix:** use `MouseSensor` and a `TouchSensor` with a delay, as `/boards` already does. `README.md` says cards can be reordered by dragging, which is currently untrue on touch screens.

### C. A card move looks undone right after a list move (medium)

`reorderList` revalidates. If a card is moved before that response arrives, the stale response replaces the board on screen. The card move **is saved** and reappears on reload. This already happened for moves within a list. It can now also be seen for moves between lists, since those are saved.

- **Reproduce:** on a slow connection, move a list and immediately move a card.
- **Suggested fix:** reapply pending card moves when new board data arrives, or stop revalidating in `reorderList`.

### D. Back shows an outdated "done" checkbox (low)

`setCardDone` does not revalidate, so the router cache keeps the old value, as in defect 8.

- **Reproduce:** check a card, go to `/boards`, press Back. It appears unchecked.
- **Suggested fix:** set the same "refresh on leave" flag that card moves now use.

## Prevention

The project has no automated tests. The most valuable first one would be an end-to-end test that drags a card to another list, reloads, and checks where it is. The optimistic update made this bug invisible to any check that did not reload.
