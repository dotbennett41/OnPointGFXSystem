# Phase 3 plan: template library

Plan source: Phase 3 in docs/plan.md, with two additions the program lead asked for on 2026-12-06:
the Player card can show a game's stats instead of the season's (for "player of the week"), and a new
**Head to head** card puts two players side by side. Phase 2 is done (docs/phase-2-report.md). Phase 1
built template 2 (Lower third: name) and template 4 (Final score), the stage, the theme lint and the
layout tests. This is the working order. Each step is reviewable on its own and starts on "go".

## What the program lead decided

- Player card: choose **season**, **most recent game**, or **a specific game** for the stats.
- Game stats for **any player**, not only WKU's. They come from box scores.
- Players on a non-conference opponent have no roster in the season data. A minimal record is made for them from the box score (name, number, position), with no headshot.
- New template, **Head to head**: two players side by side (same sport, any team, teammates allowed), each side on season or a game, the better value on each row highlighted.
- Key stats, mainly basketball and football (the tables are in "Key stats" below). The other sports get the plan's fallbacks.

## Facts checked before planning

ESPN's `summary?event=<id>` returned a full box score for a WKU men's basketball game and a WKU football game on 2026-12-06. Both teams' players are in the one response, with ESPN's athlete ids, which are the same ids our player ids end in (`wku-football-4920158`). Basketball has one stat group (MIN, PTS, FG as "6-12", 3PT, FT, REB, AST, TO, STL, BLK, OREB, DREB, PF). Football has one group per category (passing, rushing, receiving, defensive, kicking and so on), and the same label (YDS) appears in several, so football stats are read by category and label together. Football's `QBR` column is ESPN's QBR, **not** the passer rating the season line shows, so the card will not print it under the name "passer rating".

## Tasks, in order

### A. Data: game stats (before any template that needs them)

1. **Schema and stat config.** Done. Approved schema change below.
   - `Snapshot.guestPlayers` (new, defaults to `{}`, so every existing snapshot still parses).
   - `config/stats/<sport>.json` gets `gameStats` (the per-game stats and how they print, e.g. basketball `fg` as "7-14", football `passCmpAtt` as "22/34"), `better` (high or low) on each stat that can be compared, and `cards` (the key stats for the Player card and Head to head, per position group for football).
   - Football position groups (QB, RB, WR and TE, DEF, K, P, other) in config, with the ESPN position codes that map to each.
   - Files: `packages/schema/src/snapshot.ts`, `jobs/shared/stats-config.ts`, `config/stats/{mbb,wbb,football}.json`, schema tests.
2. **Box score adapter.** Done. Reads `summary?event=<id>` and maps both teams' players to game stat lines (`scope: 'game'`, `gameId` set). Basketball by label, football by category and label. Recorded fixtures for one basketball and one football game (record with a separate script, never in tests). A player the season data does not know becomes a guest player. Files: `jobs/adapters/espn/boxscore.ts`, `fixtures/espn/*-boxscore-*.json`, `jobs/adapters/espn/recording-plans.ts`, tests.
3. **Weekly pull collects them.** Done. For each sport with game stats configured: WKU's last 3 finals (`gameStatsGames` in `config/scope.json`) and each conference team's most recent final, each game fetched once. About 13 extra requests per sport. A box score that fails is a warning, never a failed run. Guest players go in `snapshot.guestPlayers`. New validation: a final game we fetched with no player lines is a warning. The data check (`npm run check:data`) and the runbook learn about game stats. Files: `jobs/weekly/run.ts`, `jobs/weekly/validate.ts`, `jobs/weekly/acceptance.ts`, tests with the fake client, `docs/runbook-data.md`.
4. **Resolvers.** Done. `playerGameStats(player, 'last' | gameId)` in `packages/schema/src/resolvers.ts`, so "this player's most recent game" resolves from a snapshot, and `topPlayer` works for either side of Head to head. Tests.

### B. Template groundwork

5. **Shared pieces.** Done (the edge-case fixtures come with each template, in its own `cases.ts`). The optional headline band (empty by default, reclaims its space, two lines, shrinks), a team block (logo, name, color, fallback to the abbreviation), a stat row, and a player block (headshot, or the large jersey number over the team logo and color). New edge-case fixtures: 14-team standings with ties, an eight-game week with WKU in it, a 24-character player name, a player with no headshot, a team with no SVG logo, a player with no box-score line. Files: `packages/templates/src/shared/`, `packages/templates/src/cases.ts`.

### C. Templates

Order is chosen so the data Phase 2 produced is used first. Each template is a folder with `manifest.json`, `template.html`, `template.css`, `data.ts`, `from-schema.ts`, `index.ts`, tests, layout checks, and an entry in the registry and the edge-case fixtures.

6. **#7 Standings.** Done. Rank, team, conference record, overall record, and the sport's own column (GB for baseball, PTS for soccer, from the stats config). Two columns above 8 rows. WKU highlighted. Volleyball prints its overall-ordered table with a note.
7. **#5 Around the conference** and **#6 Upcoming schedule.** Done. Up to 8 results in two columns with WKU's game highlighted; the next 3 to 6 opponents with date, home or away, time (TBA when missing) and TV. ESPN's `timeValid: false` becomes `Game.timeTbd` (additive, optional). More than 8 games keep the earliest and always WKU's.
8. Done. **#3 Lower third: topic**, **#1 Corner bug** and **#11 Full-screen text.** The manual-text templates. Corner bug uses a placeholder show logo in Studio Gray until Phase 5 supplies the real one.
9. **#9 Player card.** Done. Headshot cutout (or the jersey fallback), name, number, position, class, key stats. Stat source: season, most recent game, or a chosen game; the game version names the game ("vs. Louisiana Tech, W 78-71"). A player with no line in the chosen game is a "missing data" case, not an empty card.
10. **#12 Head to head** (new, number 12 in the template list). Done. Two player blocks, 4 to 6 rows of the stats both players have, the better value highlighted using `better`, ties highlighted on neither. Different position groups show only shared stats; none shared, and it will not go to air. Sport must match.
11. Done. **#10 Stat leaders** and **#8 Matchup preview.** Top 5 with headshot or logo; two teams with records, 3 to 4 comparison stats, date and venue, dropping any stat either team lacks. The pipeline has no team-level stat lines, so the comparisons are the records the weekly pull already has (conference, road against home, streak) and each team's leader in the sport's first leader list. Team stat lines (points per game, and so on) can be added later without changing the template.

### D. Proof

12. **Screenshots and real-data render.** Done, except your approval of the screenshots in CI. Playwright screenshots of every template across full data, missing data and longest names, with and without a headline for the full-screen ones, in Studio Gray, recorded in CI and approved by you. A smoke render of every template from the real snapshot (attached to the run) so a broken one shows before anyone opens the app.
13. **Phase report.** Done. `docs/phase-3-report.md`: what was built, each acceptance criterion and how it was verified, known gaps, screenshots.

## Key stats

**Basketball (men's and women's).** Season: PPG, RPG, APG, FG%, 3P%, SPG and BPG. Game: PTS, REB, AST, FG (made-attempted), 3P (made-attempted), STL and BLK. Head to head adds turnovers as a lower-is-better row. One list for every position.

**Football**, by position group. Season and game use the same keys where ESPN gives both.

| Group                            | Key stats                                                                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ |
| QB                               | Comp-att, pass yards, pass TD, INT thrown, rush yards, rush TD (passer rating on the season card only) |
| RB                               | Carries, rush yards, yards per carry, rush TD, receptions                                              |
| WR and TE                        | Receptions, receiving yards, yards per reception, receiving TD                                         |
| DEF                              | Total tackles, tackles for loss, sacks, interceptions, passes defended                                 |
| Other (kicker, punter, returner) | No stat row. The card shows the missing-stats fallback                                                 |

Interceptions thrown, turnovers and fumbles lost are lower-is-better.

**Other sports.** Volleyball, women's soccer, softball and baseball have no player stats source, so their Player cards render with no stat row, as the plan says. Nothing changes in the templates when stats arrive.

## Schema change (approved)

Add `guestPlayers: Record<Id, Player>` to `Snapshot`, defaulting to `{}`. It is additive: old snapshots parse, new ones carry players the season data does not have. I considered putting these players in the season data and rejected it: season data is written by season setup, not the weekly pull, and the Publish and Load version stamp would change every Friday. A guest player has the same shape as any player (`headshot` all null, `prov.source` `espn`), and its id follows the same pattern (`<teamId>-<sport>-<espnId>`), so the templates treat it like any other.

**Correction to what I said earlier:** I told you the guest players would not change the schema. They need this one additive field.

## Files created or changed

New: `packages/templates/src/{standings,around-the-conference,upcoming-schedule,lower-third-topic,corner-bug,full-screen-text,player-card,head-to-head,stat-leaders,matchup-preview}/`, `packages/templates/src/shared/`, `jobs/adapters/espn/boxscore.ts`, box-score fixtures and a recording plan, `docs/phase-3-report.md`.
Changed: `packages/schema/src/{snapshot,resolvers}.ts`, `config/stats/*.json`, `config/scope.json`, `jobs/weekly/*`, `packages/templates/src/{index,cases}.ts`, `docs/runbook-data.md`, `docs/plan.md` (template 12 and the game-stat rule), `CHANGELOG.md`.

## Decided by the program lead (2026-12-06)

- `Snapshot.guestPlayers` is approved.
- WKU's last 3 games is enough for now. A setting for the whole season (`gameStatsGames` in `config/scope.json`) can come later; it is one number to change, at about 12 more requests per sport.
- Template 12, Head to head, is approved. docs/plan.md is updated when step 5 lands.
- Kickers and punters get stats (see the table above). Season stats for them need a `statCategories` entry in `config/scope.json` and fields in `config/stats/football.json` that do not exist yet, so step 1 adds them.

## Departures from the plan

- Template 12, Head to head, is new.
- Template 9 gains a stat source (season or game), and the snapshot gains game stat lines and guest players. Phase 2's done-when does not cover them, so the data check gets extra rules for them rather than a reopened phase.
- Controls to choose a template's stat source, game or players live in the Rundown edit panel, which is Phase 4. In Phase 3 they are fields in the template's data, set by the fixtures and the resolvers.
