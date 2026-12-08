# Phase 4.5 report: control app UI pass

Plan: docs/plans/phase-4.5.md (approved 2026-12-08, with seven recorded decisions). Screenshots are in
docs/phase-4.5-screenshots.

## The short version

The control app has a new layout and one new feature.

- **One top bar.** An **Edit / Live** switch, a **Data** chip (week and how old; click it for Review),
  the save pill, a gear for this PC's name, Export and Import, and **one red Clear button** at the top
  right. The second "cut everything" bar on Live is gone. Clear does exactly what Shift+Esc does.
- **Edit** is a workspace: a compact list on the left, the selected item as a large picture (drawn by
  the real output page) on the right, with a bar above it (what it is, sport, what it is about, Undo,
  Redo, move, Duplicate, Delete). Today's form is still there under **More options**.
- **Click the graphic to change it.** Every piece that can change is a button over the picture: a
  player, a team, a game, text, the rows, an optional piece. Click, tap, right-click, or Tab and Enter.
  Players open a roster by jersey number with a search and **Another team**; people who would not draw
  or would draw with a gap are flagged before you pick; pointing at a name previews it without saving.
- **Fast duplicates.** **Duplicate, same team, next player** (player card) and **Make the right player
  the same team** (head to head).
- **Live** puts Preview beside Program, the Take row under them, the per-layer Clear buttons at the very
  bottom (away from Take), and Quick fix, the addresses and the log in a rail that folds away.
- **Touch.** Every button, select and menu opener is at least 44 px; on a tablet the pieces are outlined
  and named all the time; nothing needs a hover or a right-click.

## What you need to do next

1. Open the Pages site (after the next Deploy Pages) and click through Edit and Live on a real computer.
2. Run the usability session (docs/phase-4-usability.md now has rows 9 to 11 for this phase).
3. Tell me what you would change. The look is deliberately plain: all colours and sizes are the existing
   CSS tokens, so the Phase 5 restyle is a stylesheet change.

## Done-when, step by step

| Step                | Done when                                                                             | How it was checked                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 Shell             | Every control from the old strip is reachable; the key and panic tests pass unchanged | Unit tests for the top bar, the save pill, the settings menu and "exactly one cut-everything button"; the Phase 4 key and panic browser tests pass                                                                                                   |
| 2 Edit workspace    | A 9-item rundown is built and edited with no sideways scroll at 1280 px               | Browser test builds the show template at 1280 wide and asserts no horizontal overflow; unit tests for list, stage, path bar, Undo and Redo, the sport chip and Ctrl K                                                                                |
| 3 Click targets     | All 12 templates pass the slot lint; screenshot baselines unchanged                   | `packages/templates/src/templates.test.ts` (each template declares its pieces, the HTML marks exactly those, each is drawn); the 122 template screenshot checks pass with no baseline change                                                         |
| 4 Piece menu        | Each kind of piece has a menu, tested for mouse, touch, right-click and keyboard      | `rundown/pieces.test.ts` (a menu for every piece of every template, and each choice still parses); screen tests for click, context menu, Escape; browser test opens a menu by keyboard (Tab focus, Enter) and by right-click on the real output page |
| 5 Swap-player panel | Swapping either side of a head to head, or a player card, takes three clicks or fewer | Screen test counts the clicks (piece, Swap player, name); `roster.test.ts` for roster order, search, and judging a player before they are picked; browser test swaps a real player card                                                              |
| 6 Fast duplicates   | Five WKU cards without picking the team twice                                         | Screen test makes five cards from one; `roster.test.ts` covers next player, wrap-around, and the right player moving to the left player's team                                                                                                       |
| 7 Live layout       | The Live screen fits at 1280 by 720 with Take visible without scrolling               | Phase 4's done-when browser test resizes to 1280 by 720 and asserts Take is on screen (sample data, with the demo banner and no shared folder, which is the tallest case)                                                                            |
| 8 Touch             | The Edit screen works on a tablet-sized window by touch alone                         | Browser test with a 820 by 1180 touch context: taps only, every control at least 44 px, no sideways scroll, Clear on the top line                                                                                                                    |
| 9 Docs              | Tests re-pointed; docs, usability script, screenshots, changelog                      | This report; docs/running-the-graphics.md; docs/phase-4-usability.md; CHANGELOG                                                                                                                                                                      |

The whole check (lint, types, 1,081 unit tests) and the 16 site browser tests pass. The three real-data
browser tests were skipped here because this container has no real data.

## Decisions and departures from the plan

- **Sport chip and search are in the Edit header, not the top bar.** They only mean something while
  building, and the top bar is shared with Live.
- **The path bar's crumbs are read-only.** Changing the sport, the player or the game is done from the
  picture or from More options, so a crumb that looks like a dropdown but does something else is avoided.
- **Redo was added** (the plan listed it; the editor had only Undo).
- **The old form stays under "More options"** and the old "hide optional pieces" checkboxes stay, next
  to the new **Hide a piece** menu (decision 4).
- **Menus and the swap panel open beside the picture, not over it**, and the picture shrinks to make
  room. Over the picture they covered the very graphic being previewed. Below 900 px wide they go
  under it.
- **Swap player buttons in the bar** do what clicking the player does. A blocked item has no picture, so
  there is nothing to click; the button is how it is fixed. It is also the plainest route on a touch
  screen.
- **"Own photo" in the player menu is a link to Review**, where photo upload already lives, not a second
  upload form.
- **Touch targets are 44 px everywhere**, not just on Edit. Desktop buttons are a few pixels taller than
  before.
- **Live: the version row and the "running" row share a line.** That is what got Take on screen at
  1280 by 720.

## Known gaps

- **A blocked item has no picture, so nothing to point at.** The Swap player buttons and More options
  cover it. Text pieces that are empty (an empty headline) have no size and so no click target; add
  them from More options.
- **Pointing at a name previews on hover and on keyboard focus.** A touch screen has no hover: a tap
  chooses, and Undo takes it back.
- **A template's pieces are rectangles from the output page's own layout**, measured after the picture
  settles (fonts, fitted text). If a picture is still moving, the button can be a moment late.
- **The usability session has not been run.** Rows 9 to 11 of the sheet are the check.
- **The Live layout was checked at 1280 by 720 and 1280 by 900 only.** A very small window stacks the
  columns, which is untested by a person.
- **Out of scope, as decided:** a timeline or play controls, camera-position options, a 9:16 output.

## How to re-check

```bash
npm run check
```

```bash
PW_CHROMIUM=/opt/pw-browsers/chromium CI= npx playwright test --project=site --trace off
```
