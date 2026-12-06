# Phase 3 report: template library

Written 2026-12-06. All 13 steps are built and pushed to `main`. This report says what was built, how
each "done when" criterion was checked, what was **not** checked, and what needs a person.

## The short version

There are now 12 templates, all in Studio Gray, all drawn from one schema and one theme. Each has a
manifest, fallbacks for every optional field, an update-in-place path and edge-case data. Every case
(longest names, missing logos, missing colors, missing photos, too many rows) is drawn in real
Chromium and checked for overflow, clipped text, the title-safe area, text contrast and chroma green.
A real men's basketball pull with box scores was drawn through every template that has data for it:
14 drawn, 5 skipped with a stated reason, 0 failed.

**The criterion is met except for one thing only you can do:** the screenshot baselines for the ten new
templates are recorded in CI, and a person approves them (see "What you need to do next").

Two additions you asked for are in: the Player card shows season stats, the most recent game, or a
chosen game, for any player (not only WKU), and there is a new template 12, Head to head.

## What you need to do next, in order

1. **Approve the new template screenshots.** Open the latest green CI run on `main`, download the
   `template-screenshots` artifact, look through it (or the contact sheets in
   `docs/phase-3-screenshots/`), then Actions, Approve screenshots, type `APPROVE`. Until then the
   screenshot comparison cannot run for the ten new templates. Layout checks already run on every PR.
2. **Run Weekly pull on GitHub.** The data branch has no box scores yet. The new run reads WKU's last
   three finals and each conference team's latest final for every sport with game stats, about 13 more
   requests per sport (I ran men's basketball on its own here: 4 of 4 box scores, 81 player lines, 32
   guest players, 0 errors).
3. **Open the Smoke render run** that follows the weekly pull (Actions, Smoke render) and read the
   summary. It lists every template as drawn, skipped (with the reason) or failed, and attaches the
   pictures.
4. **Fix Kennesaw State's colors.** The data has none, so its rows draw a neutral block (the graphics
   say so in the log). Add `colors` for it in `config/teams.json`.
5. Still open from Phase 2: the SMTP secrets and the email rule, and the volleyball and women's soccer
   roster CSVs.

## What was built

| #   | Template              | Notes                                                                                          |
| --- | --------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Corner bug            | Show logo and a short label. No team needed.                                                   |
| 2   | Lower third: name     | From Phase 1.                                                                                  |
| 3   | Lower third: topic    | One or two lines, optional team logo and color stripe.                                         |
| 4   | Final score           | From Phase 1.                                                                                  |
| 5   | Around the conference | One column to 4 games, two above. Unplayed games show date and time. WKU's game is picked out. |
| 6   | Upcoming schedule     | Next games with vs or at, opponent, record, time (TBA when ESPN has none) and TV.              |
| 7   | Standings             | Up to 14 rows, ties, logos, optional headline.                                                 |
| 8   | Matchup preview       | Two teams, records (conference, road and home, streak), each team's leader, date and venue.    |
| 9   | Player card           | Season, most recent game, or a chosen game. 1 to 6 key stats, by sport and football position.  |
| 10  | Stat leaders          | Top 1 to 5 in a category for the team or the conference. Ties print T2.                        |
| 11  | Full-screen text      | Quote or statement with attribution, optional headline and team.                               |
| 12  | Head to head          | Two players, either side on a season or a game, up to 6 shared stats, the better value lit.    |

(Numbers follow `docs/plan.md`. Each lives in `packages/templates/src/<name>/` with `manifest.json`,
`template.html`, `template.css`, `data.ts`, `from-schema.ts`, `index.ts` and `cases.ts`.)

Behind them:

- **Game stats pipeline (steps 1 to 4).** New `Snapshot.guestPlayers` (approved, additive, old
  snapshots still parse). `config/stats/<sport>.json` now holds game stats, which value is better,
  and the key stats per card (football by position group). An ESPN box score adapter reads basketball
  by label and football by category and label. The weekly pull collects WKU's last three finals and
  each conference team's latest final, and a failed box score is a warning, never a failed run.
  Resolvers `playerGameStats` and `topPlayer` answer "this player's most recent game".
- **Shared template pieces (step 5).** Headline band, team plate, team color, photo with jersey
  fallback, and a stat formatter mirrored from the jobs package and tested for parity, so the control
  app and the weekly pull print a stat the same way.
- **Smoke render (step 12).** `buildSmokeCases` builds every template from a real snapshot the way the
  control app will, a `smoke` Playwright project draws them, and the Smoke render workflow runs after
  the Weekly pull. It fails only when a builder produces data its own schema rejects. Everything else
  (layout findings, warnings, nothing to draw) is reported, not failed.
- `Game.timeTbd` (small additive schema change) so a game with no start time says TBA rather than a
  made-up midnight.

## Done-when, criterion by criterion

**"The remaining 9 templates, each with a manifest, fallbacks and an update-in-place transition."**
Met, and there are 10 new templates (9 planned plus Head to head). `templates.test.ts` checks that
every folder has a manifest that parses, is registered, and has cases; every template's tests check its
fallbacks, mount it, call `update` with new data and check
the DOM changed in place. Verified by 740 unit tests (`npm run check`).

**"Playwright screenshot tests for every template across full data, missing data and longest names, in
Studio Gray."** Built and running. 122 browser tests run in 46 seconds, one per case plus the output
mode checks, each taking a screenshot. The cases per template include full data, no logo, no color,
broken logo, longest names, fewest and most rows, with and without a headline (full-screen ones),
no headshot, a player who did not play, and a stat the player lacks. The comparison against approved
images runs when `XP_COMPARE=1`, and the baselines are recorded only in CI. **Not yet done: your
approval of the ten new templates' baselines.**

**"No overflow, no clipped text, no unreadable color pairs."** Met for every case. Each case fails
the run when text did not fit even at its smallest size, text is wider than its box, content leaves
the title-safe area (96, 54) to (1824, 1026), text is under 4.5 to 1 against its background, or any
pixel of chroma green appears. A clean case also fails if it logs a warning, so a template that
silently falls back cannot slip through. Cases that should warn (no colors, broken logo) name the
words they must log.

**"Renders from the real snapshot."** Met for men's basketball, checked on a live pull (details below).
Not checked for any other sport, because none had box scores or games in the snapshot I ran. The
smoke render will check them after the next Weekly pull.

### The real-data run

A live men's basketball Weekly pull on 2026-12-06 (week 2026-W49, 0 errors, 2 warnings: Campbellsville
has no logo; ESPN and NCAA.com disagree on Jacksonville State's record, 5-6 against 5-5) then the
smoke render:

- Drawn (14): the four manual-text templates, final score, standings, upcoming schedule, matchup
  preview, stat leaders for the team and for the conference, and player cards for the season, the
  last game and a box-score guest (a Belmont player who is not in WKU's season data).
- Skipped (5): Around the conference (no conference games in the last seven days), plus the four
  other sports (no games in this partial snapshot).
- Head to head first skipped because WKU's next opponent has no season stats (the pull has stats for WKU
  and its conference only). The smoke render now falls back to the best other player on the conference
  list, and then drew it (a WKU guard against an FIU guard).
- Findings: Kennesaw State has no team colors (warning above). Nothing failed layout.

## Known gaps

- **Not wired into the control app.** The templates and the resolvers are done, but choosing a game or
  a player for a card lives in the Rundown edit panel, which is Phase 4. Until then those choices are
  fields in the template's data.
- **Player stats exist only for men's and women's basketball and football.** Volleyball, women's soccer,
  softball and baseball have no source, so their Player cards show the "No stats for this sport yet"
  note. Nothing in the templates changes when a source arrives.
- **Football:** some positions have no stat row (offensive linemen, long snappers), and the card says
  "Stats are not tracked for this position". ESPN sometimes lists a punter as `PK`, so he gets the
  kicker row; fix it in `config/manual/football.csv`. Players from an opponent's box score carry no
  position in ESPN's box score, so their football card has no stat row.
- **No team-level stat lines in the pipeline.** Matchup preview therefore compares records and each
  team's leader, not points per game. Adding team lines later does not change the template.
- **Head to head needs a matching scope:** season against season, or a game against a game. Same
  sport. It refuses (and will not go to air) when the two players share no stat.
- **Box scores cover WKU's last three finals** and each conference team's latest. A player card for an
  older WKU game has no stats. One number in `config/scope.json` (`gameStatsGames`) widens it, at
  about 12 requests more per sport.
- **Neutral-site games** print home and away as ESPN lists them.
- **Season stats only for WKU and its conference.** A non-conference opponent's player can show a
  game from a box score, not a season line.
- **Screenshot baselines** for the ten new templates are waiting for approval in CI.
- **Local Chromium renders differ slightly from CI's** (fonts and antialiasing), which is why the
  contact sheets in `docs/phase-3-screenshots/` are for people to look at and are not the baselines.

## Decisions and departures

- Template 12, Head to head, is new (approved). `docs/plan.md` now lists 12 templates.
- `Snapshot.guestPlayers` (approved): box-score players the season data does not have, without a
  headshot, same shape and id pattern as any player.
- WKU's last 3 games get box scores for now (approved); the season option can come later.
- Kickers and punters have stats (approved).
- The player-stats source is ESPN, not NCAA.com (Phase 2's departure, unchanged).
- ESPN's football `QBR` column is not the passer rating, so the card never prints it under that name.

## Screenshots

Contact sheets (every case of a template on one page, from local Chromium) are in
`docs/phase-3-screenshots/`: `corner-bug`, `lower-third-name`, `lower-third-topic`, `final-score`,
`around-the-conference`, `upcoming-schedule`, `standings`, `matchup-preview`, `player-card`,
`stat-leaders`, `full-screen-text` and `head-to-head`. The approved baselines come from CI.

## How to re-check

```bash
npm run check                                          # lint, types, 740 tests
PW_CHROMIUM=/opt/pw-browsers/chromium CI= npx playwright test --project=templates --trace off
PW_CHROMIUM=/opt/pw-browsers/chromium CI= npx playwright test --project=smoke --trace off   # needs ./data
```
