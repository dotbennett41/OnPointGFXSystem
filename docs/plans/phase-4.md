# Phase 4 plan: control room app

Plan source: Phase 4 in docs/plan.md ("Control room app" and "Two rooms: Publish and Load"). Phase 3 is
done (docs/phase-3-report.md): 12 templates, resolvers, game stats and the smoke render. What exists
today is the Phase 1 minimal control page (`apps/control`, about 780 lines: pick a game, build a final
score or a lower third, take, update, clear, panic). This is the working order. Each step is
reviewable on its own and starts on "go".

## Where things stand

- Messaging, the bridge and the output page already carry take, update, clear and panic, with state
  recovery. They do not change in this phase except to add Publish and Load transport (step 8).
- Overrides have a schema and `applyOverrides` (`packages/schema/src/overrides.ts`), but nothing
  writes them yet.
- Template data is built in the control app with each template's `from-schema.ts`, so the output
  page never needs the season file. The Phase 3 smoke render already builds all 12 that way, and its
  builder code (`packages/templates/src/smoke.ts`) is the model for the Rundown's item builders.
- Not built yet: any state file, rundown, review screen, publish or load.

## Design rules for the whole phase

- **Rules that cannot be broken at 2x speed.** Nothing destructive on one key. Keys act on air only on
  the Live screen with focus. A stray key in another app never fires a graphic.
- **State is one file** (the plan's "local state"), written on every change, with IndexedDB as the
  fallback and an Export and Import button for moving PCs.
- **A rundown item is data, not a render.** `{template, subject or resolver, manual text, options}`.
  It is resolved against the current snapshot and overrides at load time, so a new week's snapshot
  re-resolves the same rundown.
- **One code path for preview, program and output.** The preview boxes mount the same templates the
  output page does.
- **No framework logic in the state code.** Like `controller.ts` today: plain TypeScript, tested
  directly, with the Preact page as a thin view.

## Tasks, in order

### A. State and rundown model (no screens yet)

1. **State file.** Done. The one local state document (zod schema, versioned): overrides (this week and
   permanent), rundowns, episode history, the cached snapshot id, quick fixes. A store with two
   backends: a folder through the File System Access API, and IndexedDB as the fallback with a
   banner. Export and Import. Tests with an in-memory backend and a fake directory handle.
2. **Rundown model and resolvers.** Done. Item shape, add, duplicate, delete with undo, reorder. A
   `resolveItem(item, snapshot, overrides)` that returns template data or a status:
   `ready`, `warning` (optional data missing), `blocked` (required data missing), with the reasons.
   One builder per template, taken from the smoke render's. The show template
   (`config/show-template.json`) seeds a rundown for the current week. Tests for every template,
   including a rundown that survives a new snapshot.
3. **Overrides in use.** Done. Apply this-week and permanent overrides between the snapshot and every
   builder. Export permanent overrides in the `config/overrides.json` format. Photo override: pick a
   file, crop it to the cutout size, store it in the state, draw it. Tests.

### B. Screens

4. **App shell and Review screen.** Done. Three screens with one nav, big targets, clear focus state. Review:
   the week, pull time, season data version, source status, every error and warning from
   `report.json` and `season-report.json` grouped by sport, a Fix button that opens the field, the
   unconfirmed crosswalk list, browse and search for any team, player, game or standings table, each
   field with its value, source and an edit box (this week only or permanent), photo upload, Refresh
   data (opens the Actions page, offers to load the new snapshot and keeps overrides), Export
   overrides.
5. **Rundown screen.** Done. The list, the searchable picker ("standings football", "player card Smith"),
   drag to reorder, duplicate, delete with undo, a thumbnail per item rendered from live data with
   its status and whether its assets are cached, the show template button, and the edit panel for the
   selected item: pin or change the subject, the Phase 3 choices (a Player card's season, last game
   or chosen game; Head to head's two players; Stat leaders' category and scope), manual text,
   headline on full-screen items, hide optional pieces, layout variant. This is where the Phase 3
   fields get their controls.
6. **Live screen.** Done. The rundown on the left, Preview (next item) and Program (on air) in the centre
   from the same template code, a status bar (output connected, which transport, snapshot week,
   clock), the key map from the plan (Enter, Esc, Shift+Esc, arrows, digits then Enter, U, B, G),
   layers (bug, lower, full) with the plan's clearing rules, focus safety, and Quick fix (typed
   text, a headline or one data field, local to this PC, with the local badge). Leaving Live while
   something is on air asks first.

### C. Two rooms

7. **Publish.** Done (with the shared-folder transport, see Departures). A numbered, locked episode file holding the rundown, typed text and headlines, this
   week's overrides, permanent overrides not yet committed, and the stamp (snapshot week and season
   data version). The button shows the last published version and whether the rundown has changed
   since.
8. **Load and transports.** Done. Live lists published versions and loads the newest. A stamp mismatch warns
   and stops until the operator confirms. A republish during the show shows a new-version notice and
   changes nothing until the operator accepts it between takes, and accepting never touches a
   graphic on air. Quick fixes survive until an accepted version replaces them. Three transports:
   shared folder, then the bridge over the room network as the fallback. The program lead ruled out
   USB (2026-12-07), so there is no stick transport; Export and Import of the state file stays as a
   manual recovery, not a transport.

### D. Proof

9. **End-to-end tests in real Chromium.** Done. The done-when as a test, with the bridge and two browser
   contexts standing in for two PCs: build a 10-item rundown from a real snapshot, fix two seeded
   data errors, publish from one, load on the other, run it to the output with keys only, make one
   quick fix, panic clear from every state (nothing on air, one layer, all three layers, mid
   transition, output disconnected). Offline after one visit still works.
10. **Usability run and phase report.** Done, except the run itself, which is yours. A written script for a person who has not seen the app (the
    done-when says "without help") and `docs/phase-4-report.md`: what was built, each criterion and
    how it was verified, known gaps, screenshots of the three screens. The run with a real person is
    yours to do; I cannot do it.

## Decided by the program lead (2026-12-07)

- Go, keep going through the steps, stopping only when something needs you in GitHub.
- Transport: no USB. Shared folder first, the bridge as the other. Step 8 builds those two.

## Questions for the program lead

1. **Default transport for Publish and Load.** Phase 0 was meant to decide it and the spikes did not.
   My recommendation: a shared folder (OneDrive or a network drive) as the default, because the state
   file already lives there, with the bridge as the second choice. Answered 2026-12-07: no USB, one
   of the other two will work, so step 8 builds both.
2. **Soft launch in February** uses the minimal page plus whatever has landed. The order above puts the
   Rundown and Live screens (steps 5 and 6) before Publish, so a single PC can run a show first.
   OK, or do you want Publish earlier?
3. **Who will test it?** Step 10 needs someone who has not seen the app. Name them when you can; it
   does not block any build step.

## Files created or changed

New: `apps/control/src/{state,store,rundown,resolve,overrides,publish,load}/`, the three screens
under `apps/control/src/screens/`, `config/show-template.json`, `docs/phase-4-report.md`.
Changed: `apps/control/src/{app.tsx,main.tsx,controller.ts}`, `packages/templates/src/smoke.ts` (its
builders become shared with the Rundown), `apps/bridge` (episode files), `docs/running-the-graphics.md`,
`CHANGELOG.md`.

## Departures from the plan

- **Thumbnails are the output page in a static mode** (`?static=1`): no connection, the parent posts a graphic and the page draws it at once with no entrance. It is the real template code and theme, so a thumbnail cannot drift from what airs. It is a small addition to `apps/output`, and the same mode will draw Live's Preview. Thumbnails load lazily.
- **Drag to reorder** works with the mouse, and every row also has up and down buttons (keyboard and touch).

- **A test-only dependency was added without asking first:** `fake-indexeddb` (devDependency), so the IndexedDB fallback of the state store is tested against a real IndexedDB API instead of a hand-made fake. Nothing ships in the app. Say so if you want it removed.
- **Panic clear is on every screen**, not only Live: Shift+Esc (the existing key) and a Panic button in the nav. The plan says keys work only on the Live screen; a stuck graphic should not be out of reach because someone is on Review. Every other key still acts only on Live. This does not change the key map.
- **Refresh data reloads the page**, after asking when something is on air. The overrides are in the state file, so they come back; the service worker fetches `latest.json` network-first, so the reload gets the newest data.
- **Crosswalk confirmation is read-only in the app.** Confirming means adding keys to `config/teams.json` and committing, which the app cannot do. The screen lists the unconfirmed matches and copies the keys.

- **Overrides reach four roots only**: `teams` and `players` in the season data, `games` and `guestPlayers` in the snapshot. Every one is keyed by id, so a path names one entity and one field. Standings rows, stat lines and leader lists are arrays and an index would point at the wrong row after the next pull, so they are not editable (a wrong stat is fixed at its source or by a manual CSV).
- **A photo is an override whose value is a data URL**, kept in the state file. The browser crops it like season setup does (top of the person, 4:3, 400 x 300 WebP) but cannot remove a background; the cropper reports a photo with one so the screen can warn. Export gives the photo back as a file named `<player id>.webp` for `config/manual/headshots/`, not as JSON.

- **The smoke render keeps its own builders** (`packages/templates/src/smoke.ts`) rather than sharing the Rundown's. The Rundown's live in `apps/control` and the templates package cannot import the app. The Rundown's tests build every kind from the fixtures, and the smoke render still builds from real data in CI.
- **`config/show-template.json` is a placeholder order**, not the show's real run of segments (I do not know it). It seeds one of each sport-bound template per sport in season. Edit it to match the show.
- **One state file per PC**, named `state-<machine id>.json`, not one file shared by every PC. Two PCs
  on the same OneDrive folder would overwrite each other's file, and a quick fix is meant to be local
  to its PC. What moves between PCs is the published episode file (step 7).
- **No USB transport** (program lead, 2026-12-07). Export and Import of the state file remain as a
  manual recovery.
- **The Phase 1 page stays at `?classic=1`.** The full Live screen needs data to build items, so with no data it cannot take even a lower third. The classic page can, and the Live screen links to it when data is missing. It is also what the Phase 1 acceptance tests drive. It shares no state with the shell.
- **Preview is a selection, not a queue.** Up, Down, a click or digits then Enter move it; Enter takes whatever it shows and moves it on one. It stops one past the last item ("End of the rundown") so Enter cannot take the last item twice by accident. Quick fix edits the item the preview is on, so to fix something already on air: pick it, fix it, press U.
- **U updates what differs.** It compares each on-air graphic with the rundown's current version of the same item and sends only those that changed, and says so when nothing did. It never puts a new graphic on air.
- **Esc acts only on a take made from this screen.** If the last-taken layer is no longer on air (cleared elsewhere, panic, a reload) Esc says "nothing to clear" rather than guess; the Clear buttons and Shift+Esc are still there. B does not count as a take for Esc. Esc with digits half-typed drops the digits first.
- **Quick fix fields.** Typed text (the manifest's editable fields: name, title, headline, text) or one text value of the drawn data, chosen from a list that leaves out pictures, colors, ids and addresses. Stored in the state file as `text.<name>` or `data.<dotted path>`. Fixes stay on this PC; accepting a published version (step 8) clears them.
- **Program and Preview frames cannot take focus** (no pointer events, no tab stop), because a click on a frame would hand it the keyboard and the keys would silently stop.
- **The shared-folder transport was built in step 7**, not step 8, because Publish has nowhere to write without one. Step 8 adds Load on top of it and the bridge as the second transport.
- **Episode files live in `episodes/` inside the folder chosen for the state file**, one file per version, `episode-001.json` and up. A number is written once and never replaced, and a new number is above everything in the folder and everything this PC has published. Two PCs publishing at the same instant onto OneDrive could still make a conflict copy (`episode-004-<PC>.json`); those are ignored by name and the next publish goes above them.
- **"Changed since" is a fingerprint**, not a diff: the rundown's items and name, the overrides that would be published, and the stamp. Quick fixes are not part of it.
- **Publishing needs the shared folder** for now. With state kept in the browser only, the button is off and says to choose a folder. The bridge transport (step 8) will give the build room another way to publish.
- **Loading copies the episode into the state file.** The control room then runs from its own copy, not from the folder or the bridge, so the show survives a dropped bridge, an unplugged drive and a reload. `Use this PC's rundown instead` goes back to the PC's own rundown (single-PC mode) and drops its quick fixes.
- **Accepting is a click, never a key and never automatic.** The plan says "between takes"; here that means the operator decides when. Accepting replaces the rundown the next Enter takes from and nothing else: what is on air stays (the output and the control link hold it, not the rundown), and U is still a separate, explicit press. The preview stays on the same item when it is still in the new version.
- **Quick fixes are dropped on every load or accept**, including the first, because a fix names an item of the version it was made on. The notice says how many before the operator clicks.
- **The episode's overrides apply on top of this PC's** for Live only. The Review and Rundown screens still show this PC's own data.
- **The bridge and the folder are tried in that order**, and a number already taken on either stops a publish rather than falling through to the other. Without a token the bridge's episode calls answer only pages the bridge served; with one, any page may call them (the token is the credential).
- **Not built:** publishing to both transports at once, deleting a version, and a page from GitHub Pages reaching a plain `http` bridge (the browser refuses mixed content, see docs/running-the-graphics.md).
- **"A person" is a script in step 9.** The test does what the done-when describes, but a script cannot be someone who has not seen the app, so "without help" is the usability run (step 10), which is yours.
- **The seeded errors are two misspellings in a copy of the sample data** (a player and a team), found with Review's search and fixed as permanent overrides. The Review screen's own issue list (report.json) is tested by the Review tests; here the point is that a fix made in the build room reaches the control room's output through the published version.
- **Panic "mid-transition" is Enter then Shift+Esc a few milliseconds apart**, then a wait longer than any entrance to see that nothing draws late. The stage's own tests cover cutting an entrance at every frame.
