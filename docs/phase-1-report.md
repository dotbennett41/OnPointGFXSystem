# Phase 1 report: walking skeleton on real data

Written 2026-12-05. All ten tasks are built, pushed and green in CI at commit `abd3324`
(jobs `check` and `layout`). This report says what was built, how each "done when" criterion was
verified, what was **not** verified, and what needs a person.

## The short version

A real WKU men's basketball final, pulled from ESPN by the job code, goes from the control page
through the bridge to an OBS-style output over a checkerboard. An output reload brings it back.
With the server stopped, both pages still open and show the real data.

**Two of the four "done when" criteria are fully met and two are partly met.** The gaps are not code.
They need things only the program can do: run the jobs on GitHub, and try the output in real OBS and
on a real switcher.

## What you need to do next, in order

1. **Approve the template screenshots.** Open the `template-screenshots` artifact on the latest green
   CI run and look at the images. If they are right, run **Actions → Approve screenshots** on `main`
   and type `APPROVE`. See docs/screenshots.md.
2. **Run the jobs on GitHub once, by hand,** so the scheduled run has something to build on:
   1. Settings → Pages → Source: **GitHub Actions**.
   2. Add the SMTP secrets (docs/runbook-data.md). Without them the jobs still run and only GitHub's own failed-run email goes out.
   3. Actions → **Season setup** → pick `mbb`. Read the summary.
   4. Actions → **Weekly pull** → Run workflow. It deploys Pages at the end.
   5. Open `…/control/` on the published site and confirm it shows the real week.
3. **Answer the open questions below.** The timezone one changes what is printed on graphics.
4. **Try the output in real OBS.** Phase 0 spike 3 is still open. Steps are in "Try it in OBS".
5. **Decide the control-room question (spike 4)** before building anything that depends on it.

## Acceptance criteria

The plan's "done when" for Phase 1, plus the bullets above it.

| #   | Criterion                                                                                  | Status                   | Evidence                                                                                                                                                                                                                                                                                                                                                        |
| --- | ------------------------------------------------------------------------------------------ | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | A real WKU men's basketball final, **pulled by the scheduled job**                         | **Partly met**           | The job code ran for real, from a cloud container, against live ESPN: Season setup (24 teams, 148 players, 46 logos, 0 errors) and the weekly pull (week 2026-W49, 18 games, 0 errors). The **scheduled** run on GitHub has not happened yet, and neither workflow has ever run there. Step 2 above closes this.                                                |
| 2   | Taken to air through the output path on **a real switcher or an OBS checkerboard preview** | **Partly met**           | Taken to air in headless Chromium: control page and output in separate browser contexts, joined only by the real bridge, output transparent over a checkerboard (`bg=checker`), as the Phase 1 plan said I would. **Not tried in real OBS or on a switcher.** Green and key modes are checked by their computed backgrounds and the stage's pixel tests.        |
| 3   | An output reload recovers program state                                                    | **Met**                  | Unit tests, a bridge test, a browser test with demo data and the acceptance test with real data. The output asks for the state, redraws with no entrance animation, and keeps asking until someone answers.                                                                                                                                                     |
| 4   | The app works with the network unplugged                                                   | **Met, with one caveat** | Browser test: visit once, **stop the bridge entirely**, reload both pages. They open from the service worker cache with the data, and reconnect by themselves when the bridge returns. Caveat: OBS's embedded browser has not been checked for service worker support. On the graphics PC the bridge serves the output locally, so the output does not need it. |
| 5   | All tests pass                                                                             | **Met**                  | 314 unit and integration tests, 30 browser tests, and 2 acceptance tests that run on demand. CI green at `abd3324`. A clean `npm ci` plus `npm run check` was run before each push.                                                                                                                                                                             |

Each bullet of the Phase 1 scope:

| Scope bullet                                                                     | Task | Status                                         |
| -------------------------------------------------------------------------------- | ---- | ---------------------------------------------- |
| Monorepo, lint, format, CI on every push                                         | 1    | Done                                           |
| Schema with entities, snapshot, resolvers, overrides                             | 2    | Done                                           |
| ESPN adapter, men's basketball                                                   | 3    | Done, ran live                                 |
| Weekly job publishing a snapshot to Pages                                        | 4    | Built and run locally. **Never run on GitHub** |
| Season setup, men's basketball                                                   | 5    | Done, ran live                                 |
| Stage: layers, theme, transitions, fit-text, contrast, safe overlay, three modes | 6    | Done                                           |
| Messaging, both transports, local bridge                                         | 7    | Done                                           |
| Studio Gray theme, templates 2 and 4                                             | 8    | Done                                           |
| Minimal control page: pick, take, clear, update                                  | 9    | Done                                           |
| Offline after one visit                                                          | 9    | Done                                           |

## Screenshots

### Real data, through the real bridge

A real final, from the snapshot the weekly job wrote: Belmont at Western Kentucky, 62 to 74. The
logos, records and line score are ESPN's. The browser test checks the numbers on screen equal the
numbers in the snapshot.

![Real final score](phase-1-screenshots/acceptance-final-score.png)

A team with no logo and no color in the data (Campbellsville). The abbreviation stands in for the
logo, the block is neutral, and the control page's log says why. Nothing is drawn on screen.

![Missing logo and color](phase-1-screenshots/acceptance-missing-logo.png)

The control page with the real week loaded, the game on air, the live preview and the output addresses.

![Control page](phase-1-screenshots/acceptance-control.png)

### Edge cases (made-up scores, real school names where the length matters)

Longest names in the conference, a headline that needs two lines, extra innings, and a postponed game:

![Long names](phase-1-screenshots/final-score-long-names.png)
![Extra innings with a two-line headline](phase-1-screenshots/final-score-extra-innings-with-headline.png)
![Postponed](phase-1-screenshots/final-score-postponed.png)
![No logo, no record](phase-1-screenshots/final-score-no-logo-no-record.png)

Lower third, over a gray stand-in for video:

![Lower third](phase-1-screenshots/lower-third-name-name-and-title.png)
![Lower third, longest case](phase-1-screenshots/lower-third-name-very-long-name-and-title.png)

All 21 template edge cases are drawn in CI and kept as the `template-screenshots` artifact.

## What was built

| Task | What                                                                         | Where                               |
| ---- | ---------------------------------------------------------------------------- | ----------------------------------- |
| 1    | Tooling: workspaces, strict TypeScript, ESLint, Prettier, Vitest, CI         | root                                |
| 2    | Schema (zod): entities, snapshot, season data, overrides, resolvers          | `packages/schema`                   |
| 3    | ESPN adapter for men's basketball, polite client, recorded fixtures          | `jobs/adapters`                     |
| 4    | Weekly pull, reports, standings, email, workflows, runbook                   | `jobs/weekly`, `.github`            |
| 5    | Season setup: team ids, rosters, logos, colors, report                       | `jobs/season`                       |
| 6    | Stage: three layers, transitions, fit-text, contrast, theme loading, modes   | `packages/stage`                    |
| 7    | One protocol, two transports, state recovery, the local bridge               | `packages/messaging`, `apps/bridge` |
| 8    | Studio Gray, templates 2 and 4, theme lint, edge cases, browser layout tests | `themes`, `packages/templates`      |
| 9    | Output page, control page, service worker, site build, `npm start`           | `apps/*`, `scripts`                 |
| 10   | This report, and the acceptance test for real data                           | `docs`, `apps/e2e`                  |

How the pieces connect: the weekly job writes a snapshot. The control page reads it, turns a game into
the template's own data (`finalScoreFromGame`), and sends a `take`. The bridge relays it and remembers
it. The output page checks the data against the template's schema, draws it on the stage, and reports
any problem to the control page's log, never to the screen.

## How to reproduce each check

```bash
npm ci && npm run check                        # lint, format, types, 314 tests
npx playwright install chromium                # once
npx playwright test                            # 30 browser tests
npm start                                      # builds the site (sample data if none) and starts the bridge
```

With real data in `./data` (the `data` branch checked out there, or the jobs run locally):

```bash
XP_ACCEPT=1 npx playwright test acceptance     # criteria 1 to 4 against real data
```

Locally, point Playwright at an installed browser with `PW_CHROMIUM=/path/to/chromium`.

## Try it in OBS (spike 3)

1. On the graphics PC: `npm start`. Add `--token SECRET` if the room network is shared: run
   `npm run build` once, then `node apps/bridge/src/main.ts --root dist/site --token SECRET`.
2. Open `http://localhost:8787/control/?bridge=auto` in Chrome or Edge on the same PC.
3. OBS: add a **Browser** source, 1920 by 1080, with the **OBS browser source** address from the control page.
4. Put a bright test video behind it. Take a graphic. Look for clean edges and no halo.
5. Reload the browser source (right-click, Refresh). The graphic should come back with no animation.
6. Write the result in `docs/spikes/`. If edges look wrong, try the chroma green address with a keyer.

## Known gaps and risks

Ordered by how likely they are to hurt on air.

1. **Never run on real hardware.** OBS and the switcher are untested (criterion 2). Whether OBS's
   embedded browser runs the service worker is unknown.
2. **The workflows have never run on GitHub.** `weekly.yml`, `season.yml` and the changed
   `deploy-pages.yml` were exercised only as commands, locally. Expect one or two small fixes on
   the first run. The Pages deploy now builds the site, and was not run.
3. **A dark team color can swap to a clashing one.** In the Belmont game both blocks are red.
   Belmont's primary in ESPN's data is navy (`182142`), which is almost the same as the dark
   backdrop (contrast 1.12, and the rule needs 1.2). So the template swapped to Belmont's red
   secondary, and now it looks like WKU's red. The rule did what it was written to do, and the result
   is still wrong for the show. Two fixes to try in Phase 3: give a dark block a light outline instead
   of swapping, and, when the two colors on screen are too close, keep the primary on one side.
4. **Records are today's, not as of the game.** A final from three weeks ago shows the team's record
   now. Correct for the latest game, wrong for older ones. Computing records as of a game needs the
   full schedule.
5. **Line scores exist only for recent games.** The conference scoreboard is read for the last 7 days.
   Older finals have no line score, so the template leaves it out (its defined fallback). `scope.json` also keeps only the
   latest 8 finals, so the schedule is a window, not the whole season.
6. **Team colors are ESPN's, with no override.** WKU's primary arrives as `e13a3e`. White text on
   it is 4.31 to 1, just under the 4.5 the rule requires, so the rule picks black (4.88). That is
   the rule working, but it may not be the program's red or the look you want. There is no per-team
   color override in `config/teams.json` yet. Adding one is small.
7. **The control room's connection (spike 4).** A page opened over plain `http://192.168.x.x` from
   another PC cannot run a service worker or save to a folder. A page loaded from GitHub Pages
   (https) cannot reach a plain `ws://` bridge. Either run the control page on the graphics PC's
   own `localhost`, or serve the bridge over `wss://` with a certificate the control-room PC trusts.
   Documented in apps/bridge/README.md. Decide this before the Live screen is built.
8. **The bridge is open to the room network unless you give it a token.** It prints a warning. Anyone
   who connects as `control` can put a graphic on air.
9. **The bridge does not fetch the newest snapshot by itself.** It serves what is in its folder.
   Until it does, rebuild with the `data` branch checked out to pick up a new week.
10. **A service worker update waits until every page is closed.** Deliberate (an output on air is
    never swapped under you). Reload the pages after a deploy.
11. **Enter takes the current tab's graphic.** The plan's "next item in the rundown" needs the
    rundown, which is Phase 4. The keys are the plan's: Enter, U, Esc, Shift+Esc.

## Departures from the plan, and additions to approve

| What                                                                                                     | Why                                                                                                                   | Decision needed                       |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Approved screenshots are recorded by a manual CI workflow, not from the first run                        | There are no approved images until a person has looked at CI's pictures. Layout checks run from day one and need none | Confirm                               |
| `happy-dom` (dev only)                                                                                   | Unit tests of code that touches the DOM, without a browser                                                            | Confirm. Not in the plan's stack list |
| Preact 11                                                                                                | The plan names Preact. 11 is the current major                                                                        | Confirm, or pin to 10                 |
| `npm start` includes labeled sample data when there is no real data                                      | A clean checkout must run. The control page shows an amber "Demo data" banner. The Pages deploy never includes it     | None                                  |
| Fonts are Barlow and Barlow Condensed, copied into `themes/studio-gray/fonts` (SIL OFL licence included) | Local files, so no internet is needed on air                                                                          | Confirm the look                      |
| `ws` (bridge)                                                                                            | In the plan's stack                                                                                                   | None                                  |

Dependencies are otherwise as in the plan: zod, Vite, Preact, Vitest, Playwright, ESLint, Prettier,
TypeScript. Nothing paid, no keys, nothing calls an AI model at show time.

## Open questions and TODOs about WKU facts

I did not guess these. Each needs an answer or a source.

1. **Timezone on graphics.** `config/scope.json` says `America/New_York`, so the control page prints
   times like "2:00 PM ET". Bowling Green is in Central time. Which should graphics show? One line to change.
2. **WKU's own colors.** ESPN's primary is used as is (see gap 6). Is there an official pair to pin?
3. **The WKU team name on air.** The templates print ESPN's school name, "Western Kentucky". Does the
   show say "Western Kentucky", "WKU" or "Hilltoppers"? `config/teams.json` `names` can set it.
4. **Decisions 6 and 7 are still unconfirmed.** I built on the defaults in the Phase 1 plan: AI-assisted
   development is allowed, and the output path is OBS with a transparent background plus an HDMI chroma
   fallback. If either is wrong, say so before Phase 2.
5. **Spikes 3 (OBS output) and 4 (control-room browser policy) need hardware** and are not recorded
   in docs/spikes/.
6. **Which account owns Pages.** The repo is personal for now. Transfer to the program's organization
   later, and re-run the source spike from a real GitHub runner (the first one was a cloud container).
7. **Season setup warnings:** ESPN has no logo and no color for Campbellsville. Add them by hand, or
   accept the neutral fallback.

## What the real run taught

- ESPN's team and schedule data are good for men's basketball. For the games I looked at, names,
  logos, records, venues and scores came through with no corrections needed.
- The job's own rules held up: it kept the previous snapshot when a pull failed (tested), published
  with one warning, and said "No conference games played yet" instead of printing an empty standings table.
- The hardest problems were not in the code. They were in the rooms: where the control page runs,
  and what the graphics PC can reach. Those are decided by spikes 3 and 4.

## Recommended start for Phase 2

1. Run the workflows on GitHub (step 2 above) and fix whatever the first run finds. Everything
   after this depends on the scheduled run being real.
2. Add the per-team color override and the same-color-teams rule, since the next templates all
   draw two teams.
3. Then the other sports through the same adapter, in the plan's order.
