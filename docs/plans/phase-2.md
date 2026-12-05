# Phase 2 plan: data pipeline

Plan source: Phase 2 in docs/plan.md. Phase 1 is done and its first live runs on GitHub were green (men's basketball, 24 teams, 18 games). This is the working order, agreed with the program lead. Each step is reviewable on its own.

## Tasks, in order

1. **First GitHub run and fixes.** Done. Season setup and the weekly pull ran green, Pages serves the control page with real data.
2. **Team color override.** Done. `colors` in `config/teams.json`. By the program lead's call, graphics use each team's own color as is, with no contrast swap and no same-color rule.
3. **ESPN for every sport in scope.** Done for men's and women's basketball: the jobs take any sport, one snapshot holds all sports in season, and the control page labels games by sport. All seven sports now run through season setup and the weekly pull, with recorded fixtures and tests. Baseball and softball are out of season until ESPN posts 2027. Volleyball and soccer rosters wait for step 5/6. Standings for football, volleyball and soccer wait for step 4. Original goal: make the season and weekly jobs take any sport (they are men's basketball only today), starting with women's basketball. Recorded fixtures per sport, never live.
4. **NCAA standings and stat leaders through ncaa-api.** Public instance first; self-host in the job if the plan's approach still holds. Retest baseball, softball, volleyball and soccer standings in season.
5. **Manual CSV adapter, headshots, gap report.** CSV always wins for the fields it sets. Headshots, cutouts and crops with a gap list in the season report; crosswalk confirmation.
6. **WKU Athletics route.** wkusports.com returns 403 to datacenter IPs. Decide with the program: run season setup from a home or campus connection and commit the output, or official roster files from Athletics, or manual CSV. No adapter is built against a source the job cannot reach.
7. **Baseball, then softball.** Preseason roster through step 6; stats.ncaa.org stays last and is only attempted if it can be reached.
8. **Weekly pull finished.** Merge, validation rules, report.json, summary email, headshot gap check, and a second same-day run that downloads nothing.

## Open questions for the program lead

- Timezone for graphics: settled. `config/scope.json` is now `America/Chicago`, so times print as CT. Game ids still use the Eastern date; they are keys, not display, and ids never change.
- Step 6: which route for WKU rosters and baseball and softball headshots.
- WKU colors and on-air name (still taken from ESPN).

## Departures from the plan

- The conference-site adapter is optional: ncaa-api standings already cover Conference USA for the sports tested, and conferenceusa.com returns 403 to datacenter IPs.
