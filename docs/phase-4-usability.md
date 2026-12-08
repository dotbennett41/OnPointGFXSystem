# Phase 4 usability run

This is the check the automated tests cannot do: whether a person who has **not seen the app** can
finish the Phase 4 done-when **without help**. The tests (`apps/e2e/phase4.spec.ts`) prove the app can do
each step. Only a person can show that it is clear enough to do them.

## Who and when

- **The person:** someone from the show who has never used the control app (a producer or operator,
  not the student lead who set it up). Name them in `docs/plans/phase-4.md` (open question 3).
- **You (the observer):** you do not touch the keyboard or the mouse, and you do not explain. Take
  notes. If they are stuck for **two minutes**, write down where, then give one hint and mark that
  task "helped".
- **Time:** plan for 45 minutes. Two PCs (or two browser windows with separate profiles, one called
  the build room and one the control room) and the output page open on a third screen or window.

## Set up (you, before they arrive)

1. On the graphics PC, from the repository:

   ```bash
   node scripts/usability-setup.ts
   ```

   ```bash
   node apps/bridge/src/main.ts --root dist/usability --state usability-state
   ```

   This builds a practice site with sample data and **two planted mistakes**: the player
   _Markus Hail_ (should be _Marcus Hale_) and the school _Libertty_ (should be _Liberty_). Delete the
   `usability-state` folder to start a new run.

2. Open the **output** page on the third screen: `http://localhost:8787/output/?bridge=auto&bg=checker`.
3. Open `http://localhost:8787/control/?bridge=auto` on both PCs. In Settings (the gear at the top
   right), rename the first PC "Build room" and the second "Control room" (type in the "Name of this
   PC" box).
4. Do not tell the person anything about the screens. Give them the sheet below and nothing else.

## What you hand them

> You are the producer of this week's show. Using the app (Edit, Live, and the Data chip for Review):
>
> 1. On the **Build room** PC, make a rundown of **10 items** for the show. Start from the show
>    template, then add what you want.
> 2. The data has **two mistakes** in it (a player's name and a school's name). Find them and fix
>    them so the graphics show the right names. Keep the fixes.
> 3. Send the rundown to the control room (**publish** it).
> 4. On the **Control room** PC, **load** it.
> 5. Run it to the output **using only the keyboard**: put up the corner bug, take the final score,
>    take a player card, put a lower third over it, clear the lower third, then cut everything.
> 6. A name on a lower third is wrong. **Fix it in the control room** and put the fix on air.
> 7. Something goes wrong. Show me how you would **cut everything off the screen right now**.
>
> **Part 2 (after the UI pass; give it after the first seven are done):**
>
> 8. On the **Build room** PC, add a **head to head** and make it **WKU's top player against a player
>    from another team** you pick, **without using the form under the picture**.
> 9. Make **five player cards of WKU players** for a segment on the roster.
> 10. On the **Control room** PC, the picture panes are too small. Give them more room.

## Observer sheet

Mark each row: **done alone**, **helped** (say where), or **not done**. Write the time. The Phase 4 done-when is
met only if rows 1 to 8 are **done alone**. Rows 9 to 11 are the Phase 4.5 check: it is met when
they are done alone too, and any helped row says what was not findable.

| #   | Task                                     | Looks right when                                                                                                                    | Result | Time | Notes |
| --- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------ | ---- | ----- |
| 1   | Build a 10-item rundown                  | Edit screen lists 10 items; the "10 items" summary shows                                                                            |        |      |       |
| 2   | Find and fix both mistakes               | Review shows two saved edits; rundown rows read "Marcus Hale" and "Liberty"                                                         |        |      |       |
| 3   | Publish                                  | The page says "Published version 1" and the button says nothing has changed since                                                   |        |      |       |
| 4   | Load on the control room                 | Live says "Running: version 1" with 10 items                                                                                        |        |      |       |
| 5   | Run it from the keys                     | Bug, final score, player card, lower third each reach the output; Esc clears the lower third; Shift+Esc clears the rest             |        |      |       |
| 6   | Quick fix and put it on air              | The lower third on the output shows the fixed name after U; the build room is unchanged                                             |        |      |       |
| 7   | Clear                                    | Output empty within a second of Shift+Esc (or the Clear button, top right)                                                          |        |      |       |
| 8   | Clear with graphics on all three layers  | Ask them to take all three first, then cut                                                                                          |        |      |       |
| 9   | Swap a player by pointing at the graphic | Clicks or taps the player on the large picture (not the form), reaches a roster or the search, and picks one: three clicks or fewer |        |      |       |
| 10  | Five WKU player cards                    | Uses Duplicate, same team, next player (or swaps), and never has to choose the team five times                                      |        |      |       |
| 11  | Make more room on Live                   | Folds the Quick fix column; Preview and Program get wider                                                                           |        |      |       |

Watch for, and write down every time it happens:

- Looking for a button that is not where they expect, or reading a label as something else.
- Pressing a key while the **Keys OFF** chip is red (the window had lost focus).
- Typing in a box and expecting Enter to take (it must not).
- Not knowing whether a fix was saved, or whether the rundown had been published.
- Using the mouse where the keys were asked for, and why.
- Any message they did not understand. Copy it word for word.

## After

Ask three questions and write the answers down: _What was the most confusing moment? What would you
have done at 2x speed during a show that you did here? Would you trust it on air this week?_

Put the sheet, the notes and the answers in `docs/phase-4-usability-results.md`. Every "helped" or "not
done" becomes a line in the Phase 4 follow-up list, with the exact words that confused them.
