# Remaining bugs

Found on 2026-12-17 while fixing the card-move bug ([report](BUG-REPORT-card-move.md)). All four were reproduced on the original code (`fca5d6a`). None is fixed.

| | Bug | Severity | Area |
| :-- | :--- | :--- | :--- |
| [A](#a-lists-cannot-be-reordered-reliably-after-one-is-deleted) | Lists cannot be reordered reliably after one is deleted | High | List drag and drop |
| [B](#b-cards-cannot-be-dragged-by-touch) | Cards cannot be dragged by touch | High on mobile | Card drag and drop |
| [C](#c-a-card-move-looks-undone-right-after-a-list-move) | A card move looks undone right after a list move | Medium | Board state |
| [D](#d-back-shows-an-outdated-done-checkbox) | Back shows an outdated "done" checkbox | Low | Router cache |

## A. Lists cannot be reordered reliably after one is deleted

**Severity:** high. The user's change is not saved.

**Where:** `deleteList` and `reorderList` in `app/actions/lists.ts`.

**Steps to reproduce**

1. Create a board with lists A, B, C, D.
2. Delete B.
3. Drag A onto C.

**Expected:** the order is C, A, D, also after a reload.

**Actual:** A snaps back and the order is still A, C, D.

**Cause:** deleting B leaves the `order` values as 0, 2, 3. `reorderList` receives a screen index (1) and treats it as an `order` value. It sets A to 1, which is still before C (2).

**Suggested fix:** insert by position and renumber the board's active lists inside the transaction, as `reorderCard` now does. This also repairs boards that already have gaps.

## B. Cards cannot be dragged by touch

**Severity:** high on mobile. A main feature is unusable.

**Where:** the sensors in `app/components/boards/BoardWithDragDrop.tsx` and the drag handle in `app/components/cards/DraggableCard.tsx`.

**Steps to reproduce**

1. Open a board with two lists on a touch screen, or with touch emulation at phone size.
2. Drag a card to the other list with a finger.

**Expected:** the card follows the finger and moves to that list.

**Actual:** the card does not move.

**Cause:** the board only uses `PointerSensor`, and cards have no `touch-action`. The browser takes the gesture for scrolling.

**Suggested fix:** use a `MouseSensor` and a `TouchSensor` with a press delay, as `SortableBoardsGrid` does on `/boards`.

**Note:** this was reproduced with Chrome touch emulation, not on a physical device.

## C. A card move looks undone right after a list move

**Severity:** medium. The data is correct, but the screen is wrong.

**Where:** `reorderList` in `app/actions/lists.ts` and the `setBoardData(board)` effect in `app/components/boards/BoardWithDragDrop.tsx`.

**Steps to reproduce**

1. Throttle the network to a slow connection.
2. Move a list.
3. Move a card before the list move has finished saving.

**Expected:** both moves stay on screen.

**Actual:** the card returns to its old position. It shows in the new one after a reload.

**Cause:** `reorderList` calls `revalidatePath`. Its response was generated before the card move and replaces the optimistic board state. On the original code this showed for moves within a list. Since moves between lists are now saved, it shows for those too.

**Suggested fix:** reapply pending card moves when new board data arrives, or stop revalidating in `reorderList`.

## D. Back shows an outdated "done" checkbox

**Severity:** low. The data is correct, but the screen is wrong.

**Where:** `setCardDone` in `app/actions/cards.ts` and `handleToggleDone` in `app/components/cards/DraggableCard.tsx`.

**Steps to reproduce**

1. Mark a card as done.
2. Click "TaskTrkr" to go to `/boards`.
3. Press the browser's Back button.

**Expected:** the card is still marked as done.

**Actual:** it appears as not done until a reload.

**Cause:** `setCardDone` intentionally does not revalidate, so the router's Back/Forward cache keeps the board as it was first loaded.

**Suggested fix:** refresh when leaving the board after a change, as card moves now do.
