# Phase 4 report: control room app

Written 2026-12-07. All 10 steps are built and pushed to `main`. This report says what was built, how
each "done when" criterion was checked, what was **not** checked, and what needs a person.

## The short version

The control app now has three screens (Review, Rundown, Live), one local state file per PC, Publish and
Load between two rooms (shared folder first, the bridge as the fallback), quick fixes, and panic clear
on every screen. The done-when is built as a browser test with two browsers standing in for two PCs and
the real bridge, and it passes.

**The criterion is met except for the part only a person can check:** a person who has not seen the app
doing it **without help**. The script and the observer sheet are in `docs/phase-4-usability.md`.

Screenshots: `docs/phase-4-screenshots/` (`review.jpg`, `rundown.jpg`, `live.jpg`, from the done-when
test, on the sample data with two planted mistakes).

## What you need to do next

1. **Run the usability session** (45 minutes, a person who has not seen the app) with
   `docs/phase-4-usability.md`. Name who in `docs/plans/phase-4.md`. Until then "without help" is
   unproven.
2. **Replace the placeholder show template.** `config/show-template.json` is my guess at a run of
   segments, not the show's real order. Give me the real segment order, or edit that file.
3. **Try it on the real machines** when you can: a shared OneDrive folder on both PCs (File System
   Access needs Chrome or Edge, and a click to allow the folder after a restart), and the bridge over
   the room network. Both are tested here, but not on your network or your policies.
4. Still open from Phase 3, none done yet: approve the new template screenshots in CI (Actions,
   Approve screenshots, type `APPROVE`), run the Weekly pull for the box-score step and read the Smoke
   render run, add Kennesaw State's colors in `config/teams.json`, the SMTP secrets and email rule, the
   volleyball and women's soccer roster CSVs.

## What was built

| Step | What                                                                                                    | Where                                       |
| ---- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1    | State file: versioned zod document, queued writes, folder / IndexedDB / memory backends, Export, Import | `apps/control/src/state`                    |
| 2    | Rundown model: items hold choices, never drawn data; one kind per template; ready / warning / blocked   | `apps/control/src/rundown`                  |
| 3    | Overrides in use: this week and permanent, checked before saving, photo crop, export                    | `apps/control/src/overrides`                |
| 4    | Shell and Review: reports by sport, Fix, search, field editor, crosswalk, refresh, export               | `apps/control/src/screens`, `review`        |
| 5    | Rundown screen: picker, drag and buttons, undo, thumbnails by the real output page, item editor         | `apps/control/src/screens`                  |
| 6    | Live: Preview, Program, key map, layers, focus chip, Quick fix                                          | `apps/control/src/live`, `screens/live.tsx` |
| 7    | Publish: numbered write-once episode files, shared folder, "changed since"                              | `apps/control/src/publish`                  |
| 8    | Load, bridge transport, fallback, mismatch stop, new-version notice                                     | `apps/control/src/load`, `apps/bridge`      |
| 9    | The done-when and panic as browser tests                                                                | `apps/e2e/phase4.spec.ts`                   |
| 10   | Usability script, practice-data setup, this report, a rewritten `docs/running-the-graphics.md`          | `docs/`, `scripts/usability-setup.ts`       |

Along the way: the output page gained a static mode (`?static=1`) that draws one graphic when its
parent asks, used for thumbnails and the Live preview; the bridge gained `/episodes`.

## Done-when, criterion by criterion

The done-when (docs/plan.md, Phase 4): _a person who has not seen the app builds a 10-item rundown from
the real snapshot, fixes two seeded data errors, publishes it from one PC, loads it on a second PC, runs
it to the output using only the keys, and makes one quick fix, without help. Panic clear works from any
state._

| Part                                 | How it was checked                                                                                                                                                                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build a 10-item rundown              | `done when` test: show template plus two lower thirds, 10 rows. On the **real snapshot** (week 2026-W49, men's basketball only) the template builds 8 items: 5 ready, 2 with warnings, 1 blocked (the template's lower third, which needs a name). Run with `XP_ACCEPT=1`.   |
| Fix two seeded data errors           | The test plants a misspelled player and school in a copy of the sample data, finds each with Review's search, fixes both as permanent edits, and checks the rundown rows and the output now show the right names.                                                            |
| Publish from one PC                  | Same test, over the real bridge: "Published version 1". Also tested into a real folder (the browser's private one) in `publish:`.                                                                                                                                            |
| Load on a second PC                  | Second browser with its own state and no fixes of its own: the corrected names reach it only through the version. A stamp mismatch stops the load until confirmed (unit and component tests).                                                                                |
| Run to the output with only the keys | Bug, jump by number, take, player card, lower third over the full-screen graphic, Esc, Shift+Esc, all by keyboard after one click to focus.                                                                                                                                  |
| One quick fix                        | Lower third's name changed in the control room, shown on air only after U, and the build room's rundown unchanged.                                                                                                                                                           |
| Panic clear from any state           | `panic clear works from every state`: nothing on air, one layer, all three layers, mid-transition (nothing draws late), output disconnected (an output that returns draws nothing), bridge down (the key says "Not sent"). Also from Review and Rundown, in the shell tests. |
| Offline after one visit              | Load a version, stop the bridge, reload the control page: the version, the rundown and the preview thumbnails still work; restart the bridge and the keys work again.                                                                                                        |
| **Without help**                     | **Not checked.** A script is not a person. See `docs/phase-4-usability.md`.                                                                                                                                                                                                  |

Test totals at the end: 982 unit and component tests pass (`npm run check`: lint, types, tests), 14
browser tests in the `site` project pass, and 3 are skipped unless `XP_ACCEPT=1` (the Phase 1 acceptance
test and the real-data run).

## Known gaps

- **The usability run has not happened.** Everything about "clear enough for someone new" is my
  judgment until a person does it. Expect findings.
- **The show template is a placeholder** (see above).
- **Only men's basketball has real data in the snapshot** I tested against. Other sports are tested on
  the fixtures and by the smoke render, not on a real pull.
- **Quick fixes are dropped on every load or accept**, including the first one. They name an item of the
  version they were made on. The notice says how many first.
- **Quick fix edits typed text or one text value.** It cannot fix a number or a stat line (those are
  fixed at the source, or by a manual CSV).
- **Overrides reach teams, players, games and guest players only.** Standings rows, stat lines and
  leader lists are arrays and an index would point at the wrong row after the next pull.
- **A photo override is cropped in the browser but cannot remove a background.** The screen warns when
  the photo has one.
- **Crosswalk confirmation is read-only in the app.** Confirming means committing keys to
  `config/teams.json`.
- **Publishing to both transports at once, deleting a version, and a page from GitHub Pages reaching a
  plain `http` bridge** are not built (the last is a browser rule, see the bridge README).
- **Two PCs publishing at the same instant onto OneDrive** could make a conflict copy of an episode
  file. Those are ignored by name, and the next publish goes above them.
- **The two rooms need a shared folder or the bridge on the room network.** There is no USB transport
  (your decision, 2026-12-07). Export and Import of the state file is the manual recovery.
- **Local Chromium renders differ slightly from CI's**, as in Phase 3, so the screenshots here are for
  people to look at.

## Decisions and departures

All listed in `docs/plans/phase-4.md`, "Departures from the plan". The main ones:

- **One state file per PC** (`state-<machine id>.json`), not one shared file: two PCs on one OneDrive
  folder would overwrite each other. What moves between PCs is the published episode file.
- **No USB** (program lead). **Shared folder, then the bridge.**
- **Panic clear on every screen**, not only Live. Every other key still acts only on Live. The key map
  itself is unchanged.
- **The Phase 1 page stays at `?classic=1`** as a plain fallback, and for the case where no data loads.
- **Accepting a new version is a click**, never a key and never automatic, and never touches what is on
  air.
- **A test-only dependency was added without asking first:** `fake-indexeddb` (devDependency), so the
  IndexedDB fallback is tested against a real IndexedDB API. Nothing ships in the app. Say so if you
  want it removed.
- `docs/plan.md` now says the episode travels by shared folder or the bridge, not USB.

## Questions for you

1. **Who will do the usability run?** Someone who has not seen the app, ideally someone who runs a
   show.
2. **What is the show's real run of segments**, for `config/show-template.json`?
3. **Soft launch in February** can use Live with its own rundown on one PC today (no Publish needed).
   Do you want it that way first and the two rooms later, or both at once?

## How to re-check

```bash
npm run check                                                           # lint, types, 982 tests
PW_CHROMIUM=/opt/pw-browsers/chromium CI= npx playwright test --project=site --trace off
XP_ACCEPT=1 PW_CHROMIUM=/opt/pw-browsers/chromium CI= npx playwright test --project=site --trace off phase4   # real data in ./data
```
