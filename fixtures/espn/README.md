# ESPN fixtures

Raw responses recorded on 2026-12-05 by `jobs/adapters/espn/record.ts`. Tests read these files and never call the live site. When ESPN changes shape, record again, fix the adapter, and keep the old files as regression tests.

- `mbb-team-98.json`: WKU men's basketball team page, 6-3 with a one-game win streak.
- `mbb-team-242.json`, `mbb-team-2534.json`: Rice and Sam Houston team pages.
- `mbb-schedule-98.json`: WKU's 32-game schedule, 9 final and 23 scheduled.
- `mbb-scoreboard-20261204-g11.json`: the Conference USA scoreboard for one day, with line scores.

All seven sports are recorded, one set per sport, listed in `jobs/adapters/espn/recording-plans.ts` (the same list the tests use). Each set has WKU's team page, schedule and roster, two other team pages, one conference scoreboard day with a final WKU game, and either the conference standings or (baseball, softball, women's soccer) the core-API member lists by season. Record one sport with `node jobs/adapters/espn/record.ts <sport>`.

`<sport>-athlete-stats-<id>.json` are single players' season statistics (basketball and football), recorded for the players listed under `statAthletes` in the recording plans. Football has a quarterback, a linebacker, a receiver, a kicker (5394214) and a punter (4806380), recorded 2026-12-06 for the key-stat lists. Every other player in the tests gets a made-up line.

`<sport>-boxscore-<eventId>.json` are one game's box score (men's and women's basketball, football), recorded 2026-12-06 from ESPN's `summary?event=` endpoint. Only the `boxscore` and `header` parts are kept; the rest of the response (plays, odds, news) is half a megabyte nothing reads. They hold both teams' players, which is how a non-conference opponent's players are found.
