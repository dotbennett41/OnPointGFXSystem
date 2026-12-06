# Phase 2 plan: data pipeline

Plan source: Phase 2 in docs/plan.md. Phase 1 is done and its first live runs on GitHub were green (men's basketball, 24 teams, 18 games). This is the working order, agreed with the program lead. Each step is reviewable on its own.

## Tasks, in order

1. **First GitHub run and fixes.** Done. Season setup and the weekly pull ran green, Pages serves the control page with real data.
2. **Team color override.** Done. `colors` in `config/teams.json`. By the program lead's call, graphics use each team's own color as is, with no contrast swap and no same-color rule.
3. **ESPN for every sport in scope.** Done for men's and women's basketball: the jobs take any sport, one snapshot holds all sports in season, and the control page labels games by sport. All seven sports now run through season setup and the weekly pull, with recorded fixtures and tests. Baseball and softball are out of season until ESPN posts 2027. Volleyball and soccer rosters wait for step 5/6. Standings for football, volleyball and soccer wait for step 4. Original goal: make the season and weekly jobs take any sport (they are men's basketball only today), starting with women's basketball. Recorded fixtures per sport, never live.
4. **NCAA standings and stat leaders through ncaa-api.** Done for what the feed supports. Standings: men's and women's basketball and football through the public instance (self-host is documented, not wired into the workflow). Volleyball, baseball, softball and soccer return an error from ncaa-api, so they have no standings; retest in season. Player season stats and leader lists: men's and women's basketball, from ESPN (ncaa-api has no per-player stats). Follow-up: football player stats and leaders, whole-season games for football and volleyball, and an overall-record volleyball table. Deferred: volleyball player stats (no roster until step 5/6), baseball, softball and soccer stats, national leaders.
5. **Manual CSV adapter, headshots, gap report.** Done. `config/manual/<sport>.csv` wins for the cells it fills and gives volleyball and soccer their rosters (the files are in the repo with only the column names). Headshots: ESPN's photo for each WKU player (basketball and football have them), cropped to 400 x 300 from the top of the player and saved as WebP; photos of our own go in `config/manual/headshots/`, with rembg removing a background when there is one. The season report lists headshot gaps and writes a crosswalk table to confirm. Left for later: nicknames and pronunciations (they need new Player fields, so a schema change to approve first), and headshots for the other sports (step 6).
6. **WKU Athletics route.** Decided by the program lead: manual CSV for now, so no WKU Athletics adapter is built (wkusports.com returns 403 to datacenter IPs, and no adapter is built against a source the job cannot reach). The lead fills in `config/manual/<sport>.csv` and `config/manual/headshots/` for volleyball, women's soccer, baseball and softball later. Official roster files from Athletics can replace the typing later; they would be loaded the same way.
7. **Baseball, then softball.** Done as far as the sources allow. The preseason roster loads in season setup from ESPN (last season's, as ESPN has not posted 2027), with new warnings for a stale roster and for people listed twice, positions ESPN has not filled in left empty, and a `remove` column in the manual CSV so a roster can be corrected. Stats: **not possible** from sources the job can reach. ESPN has no individual college baseball or softball stats, stats.ncaa.org returns 403 to datacenter IPs (so no adapter, as with step 6), and ncaa-api's baseball lists are national top-250 only, which cannot make team or conference lists. Baseball and softball have no stat lines or leader lists until a source appears. Standings and the in-season weekly pull wait for ESPN to post 2027.
8. **Weekly pull finished.** Merge, validation rules, report.json, summary email, headshot gap check, and a second same-day run that downloads nothing.

## Open questions for the program lead

- Timezone for graphics: settled. `config/scope.json` is now `America/Chicago`, so times print as CT. Game ids still use the Eastern date; they are keys, not display, and ids never change.
- Step 6: settled for now. Manual CSV, filled in by the program lead later. Official Athletics files remain the better long-term route.
- WKU colors and on-air name (still taken from ESPN).

## Departures from the plan

- The conference-site adapter is optional: ncaa-api standings already cover Conference USA for the sports tested, and conferenceusa.com returns 403 to datacenter IPs.
