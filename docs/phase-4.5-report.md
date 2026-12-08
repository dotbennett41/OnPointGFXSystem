# Phase 4.5 report: control app UI pass

Plan: docs/plans/phase-4.5.md (approved 2026-12-08, with seven recorded decisions). Screenshots are in
docs/phase-4.5-screenshots.

## The short version

The control app has a new layout and one new feature.

- **One top bar.** An **Edit / Live** switch, a **Data** chip (week and how old; click it for Review),
  the save pill, a gear for this PC's name, Export and Import, and **one red Clear button** at the top
  right. The second "cut everything" bar on Live is gone. Clear does exactly what Shift+Esc does.
- **Edit** is a workspace: a compact list on the left, the selected item as a large picture (drawn by
  the real output page) on the right, with a bar above it (what it is, sport, what it is about,
  Duplicate, Delete, Undo, Redo). After the first look at the live site the form under the picture
  was removed and the layout was matched to the mockup more closely (see "Second pass" below).
- **Click the graphic to change it.** Every piece that can change is a button over the picture: a
  player, a team, a game, text, the rows, an optional piece. Click, right-click, or Tab and Enter.
  Players open a roster by jersey number with a search and **Another team**; people who would not draw
  or would draw with a gap are flagged before you pick; pointing at a name previews it without saving.
- **Fast duplicates.** **Duplicate, same team, next player** (player card) and **Make the right player
  the same team** (head to head).
- **Live** puts Preview beside Program, the Take row under them, the per-layer Clear buttons at the very
  bottom (away from Take), and Quick fix, the addresses and the log in a rail that folds away.
- **Mouse and keyboard.** Nothing needs a hover or a right-click; every control can be reached with Tab.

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
| 8 Touch             | Dropped: the show runs on a mouse and keyboard, so there is no touch or tablet layout | n/a                                                                                                                                                                                                                                                  |
| 9 Docs              | Tests re-pointed; docs, usability script, screenshots, changelog                      | This report; docs/running-the-graphics.md; docs/phase-4-usability.md; CHANGELOG                                                                                                                                                                      |

The whole check (lint, types, 1,081 unit tests) and the 16 site browser tests pass. The three real-data
browser tests were skipped here because this container has no real data.

## Decisions and departures from the plan

- **The show menu, sport and search are in the top bar on Edit** (the mockup puts them there); they
  are drawn into a slot of the shared bar and are not there on Live or Review.
- **Only the Sport crumb on the path bar is a dropdown** (for graphics that belong to a sport). The
  player, game and text are changed from the picture.
- **Redo was added** (the plan listed it; the editor had only Undo).
- **The old form ("More options") is gone**, as asked after the first look at the live site. Everything
  it did is on the pieces menus; **Hide a piece** is the one way to hide an optional piece.
- **Menus and the swap panel open beside the picture, not over it**, and the picture shrinks to make
  room. Over the picture they covered the very graphic being previewed. (The third pass put them back
  over the picture, see below.)
- **Swap player buttons in the bar** do what clicking the player does. A blocked item has no picture, so
  there is nothing to click; the button is how it is fixed.
- **"Own photo" in the player menu is a link to Review**, where photo upload already lives, not a second
  upload form.
- **Live: the version row and the "running" row share a line.** That is what got Take on screen at
  1280 by 720.

## Known gaps

- **A blocked item has no picture, so nothing to point at.** A row of buttons under the empty
  picture ("There is no picture yet. Fill in: Name, Title") opens the same piece menus, and the Swap
  player buttons cover a missing player. Text that is still empty (a headline nobody has typed) has no
  size on a picture that does draw, so it gets an "Add headline" button under the picture instead.
- **Pointing at a name previews on hover and on keyboard focus.** Choosing saves it, and Undo takes it back.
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

## Second pass against the mockup (after the first look at the live site)

- **Top bar**: Extra Point, the show menu, the sport, the search; then Data, Saved, the gear, the
  **Edit / Live** switch and Clear at the right. "New from the show template" and "New blank rundown" live
  inside the show menu (it opens by itself when there is no rundown yet). On a laptop the save pill
  says only "Saved"; its tooltip has where.
- **+ Add a graphic** is a dashed button at the bottom left of the list, with the mockup's hint line.
  Publish moved to the same foot.
- **No form under the graphic.** A graphic with no picture yet (a lower third with no name) gets a row
  of buttons for its pieces.
- **No up and down buttons.** Each row has a grip (three bars). Drag with a mouse, or
  focus it and use the arrow keys. Duplicate and Delete stay.
- Tests: the unit and browser tests that typed into the old form now use the pieces menu; new checks
  for the arrow keys on the grip.

## Third pass against the mockup (after comparing the live site to it, line by line)

The mockup was rendered and set beside a screenshot of the live site. Changes made:

- **One control size.** 36 px (the mockup's size; the 44 px
  everywhere of the first pass made the bar heavy). Outlined buttons with chevrons for the show menu and
  the sport, a search with a magnifier and a Ctrl K badge, the data as plain text with a reload button.
- **Clear is not on Edit.** Publish is in its place (Shift+Esc still works). The save pill is small
  ("Saved", where in its tooltip, shown in full only on very wide screens).
- **List**: one-line header ("9 items · 8 ready · 1 blocked"), titles clamp to two lines, 96 by 54
  pictures, a quieter grip, only the Add button and its hint at the foot.
- **Path bar**: Graphic › Sport › Stats from › Players, each a dropdown or a button; icon buttons; the words
  drop away under about 1500 px. **Graphic** changes the kind in place (`editor.retemplate`, one undo
  step). Delete stays (a trash button).
- **Under the picture**: chip pills and the right-hand hint. The Swap player and Duplicate buttons that were
  there are gone; they are in the piece menu ("Swap player", "Copy to the next item", Ctrl D).
- **Menu and swap panel float over the picture**, side by side, styled like the mockup: the menu has
  Season | Last game | Pick a game on top; the roster is flat rows with outlined flags.
- Not built: "Show the player for ..." as its own row (the segmented control covers it), and "Hide the
  photo" (no template can hide its photo). The Live screen has not been compared to the mockup yet.

## Touch removed

The first plan had a touch and tablet pass (44 px targets, outlined pieces on a touch screen, a stacked
layout, a tablet browser test). The show runs on a mouse and keyboard in the control room, so all of it
is gone: the `hover: none` and narrow-screen CSS, the finger drag on the grip (mouse drag and the arrow
keys stay), the tablet browser test and its screenshot.

## Add a graphic is a gallery

**+ Add a graphic** used to list every combination ("Final score · Men's basketball", "... · Women's
basketball", and so on). It is now a gallery with one card per kind of graphic: a picture drawn by the real
output page, with the name under it. Clicking a card adds that kind, with the top bar's sport (or the first
sport that has something to draw for that kind) and the usual defaults; the sport and game are then changed from the path bar dropdowns.
Kinds that are text (lower thirds, full-screen text, corner bug) show example words in their card only; the
item added is empty. A kind with nothing to draw this week shows "No preview yet". Escape or a click outside
closes it. It is one column inside the list that scrolls up and down, so it is never cut off. The top-bar search still lists
specific options.

## Live, rebuilt from the mockup

The Live screen was rebuilt to match boards 3 to 5 of the mockup (the design canvas), which the user
approved, with Quick fix pushing the middle narrower and the clock kept on screen:

- **Top bar:** the version menu (a list of versions with RUNNING and NEW tags, **Load version N**, **Check
  for new versions**, **Use this PC's rundown instead**) and the Bridge, Output seen and Keys chips. The
  old status strip and the Running / Version rows are gone.
- **Notices** (a newer version, a data mismatch, the result of a load, demo data) sit at the top of the middle.
- **Rundown** with pictures, chips and status dots, like Edit's. **Preview** and **Program** side by side
  with their titles above, Program framed in red while something is on air. **Take** row with the clock at
  its right. **On air · clear one layer** at the bottom.
- **Quick fix** column: item name, fields (marked "fixed on this PC"), **Reset this fix**, output addresses,
  output log. The page fills the window; the rundown and middle scroll inside themselves.
- Kept as before: every key, what each button does, panic from anywhere.
- Small additions the mockup did not draw: a **Fix another field** list in Quick fix (it is how a field
  other than the typed text is fixed), and the full Load mismatch / error notices.
