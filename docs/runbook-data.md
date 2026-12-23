# Runbook: the data jobs

Two jobs keep the data fresh. Both write to the `data` branch, never to `main`, and both are safe to run again.

## One-time setup (a program owner does this once)

1. **Pages.** Settings > Pages > Source: GitHub Actions.
2. **Email.** Settings > Secrets and variables > Actions. Add these secrets from a program-owned mailbox:
   `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `MAIL_TO` (several addresses separated by commas).
   Optional secret `SMTP_PORT` (default 465, implicit TLS). Without these the jobs still run and only GitHub's own failed-run email is sent.
3. **Contact (optional).** Add the repository variable `CONTACT_EMAIL` if the program wants the data sources to see a contact address in the User-Agent. It is not set by default.

## Season setup (by hand, once per sport per season)

Run when the sport's roster posts.

1. Edit `config/scope.json`: season, and for the sport its home team ESPN id and conference group. ESPN team ids differ per sport (WKU is 98 in basketball but 84 in baseball), so each sport has its own entry. A new sport needs an entry and a pin in `config/teams.json` (for example `"wbb:98": "wku"`) so WKU keeps one id across sports.
2. Actions > Season setup > Run workflow. Pick the sport.
3. Read the run summary and `season/<season>-<sport>.report.json` on the data branch. Errors need a fix, warnings are worth a look.
4. To fix a name or abbreviation, add it to `config/teams.json` under `names`, then run again. To force a team id, add a pin (`"mbb:98": "wku"`).
5. To fix a team color, add it under `colors` by team id, then run again. Set only the slot that is wrong; the other keeps the feed's value. A color set here replaces the feed's on every run, so it stays fixed:

   ```json
   "colors": { "belmont": { "primary": "182142", "secondary": "ffd100" } }
   ```

   Use six hex digits, with or without `#`. A team id that is not in the season data is reported as a warning, so a typo does not pass silently.

   Colors reach every team in the season file, not only teams in the sport you ran. One run of any sport is enough after a color change.

Graphics draw each team in its own primary color, as the data has it, even when it is dark or matches the other team. The secondary is used only if a team has no primary, and a gray block only if it has neither. Only the text on the block adapts, so it always reads.

### The seven sports

All seven are set up in `config/scope.json`. What differs between them:

| Sport              | ESPN team id | Conference group | In season now | What to know                                                                                                                                                                                                                              |
| ------------------ | ------------ | ---------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Men's basketball   | 98           | 11               | yes           | Full.                                                                                                                                                                                                                                     |
| Women's basketball | 98           | 11               | yes           | Full.                                                                                                                                                                                                                                     |
| Football           | 98           | 12               | yes           | Rosters come in position groups, about 100 players per team.                                                                                                                                                                              |
| Volleyball         | 98           | 57               | yes           | **ESPN has no roster.** The report warns until one is added (WKU Athletics or CSV, Phase 2 step 5/6). Scores come as sets.                                                                                                                |
| Women's soccer     | 20324        | 27               | yes           | **ESPN has no roster, no standings and no conference member list.** Members are found from each team's own page. No halves in the line score.                                                                                             |
| Baseball           | 84           | 50               | **no**        | ESPN has not posted the 2027 season yet, so season setup loads last season's roster and conference list (the report says so). Run season setup again when the 2027 schedule appears, then set `inSeason` to `true`. No headshots on ESPN. |
| Softball           | 496          | 60               | **no**        | Same as baseball.                                                                                                                                                                                                                         |

Team ids and conference groups come from ESPN and were checked in December 2026. If a sport's season setup reports no members, the group id is the first thing to check. Standings are built from team records for the sports that have conference records. Football gets its standings from NCAA.com (below). Volleyball is ordered by overall record, because ESPN's team pages carry no conference record for it (`standingsBy: "overall"` in `config/scope.json`; the weekly report says so and the table's conference column stays empty). Women's soccer has no standings yet: ESPN has none, and NCAA.com's feed returns an error for it.

## Manual roster CSV

`config/manual/<sport>.csv` holds players and corrections kept by hand. It is how volleyball and women's soccer get a roster (ESPN has none), and how a walk-on is added or a wrong name, number or hometown is fixed. **A filled cell always wins over ESPN. An empty cell leaves ESPN alone.** Season setup reads it, so after editing the file run **Season setup** for that sport. The columns, how a row finds its player and what the report says about a bad row are in `config/manual/README.md`.

`config/manual/volleyball.csv` and `wsoccer.csv` are in the repo with only the column names. Nobody has filled in WKU's players: they come from WKU Athletics or the team (Phase 2 step 6).

## Whose rosters

By default season setup collects a roster for WKU and its conference, and the weekly pull collects season stats for those players. A team WKU plays outside the conference then has no players: it is missing from the team picker in the control app, and its players show "No stats yet". `rosterTeams` in `config/scope.json` changes that: `"schedule"` also collects every team on WKU's schedule (about 12 more teams for men's basketball, 13 for women's), with a roster each in season setup and season stats in the weekly pull. It costs one roster request per team and one stats request per player, at the usual two requests a second: a few minutes more a run. Men's and women's basketball are set to `schedule`. Football stays on `conference` (about 1,200 more players). The conference leader lists are still conference only. Whether those opponents get photos is the `headshots` setting (below).

After changing it, run Season setup for the sport, then the weekly pull.

## Headshots

Season setup makes a cutout for each of **WKU's** players by default (`headshots` in `config/scope.json` is `home`; `conference` does every conference player, `schedule` adds every player on a non-conference team WKU plays, which needs `rosterTeams` on `schedule` too, and `none` turns it off). Men's and women's basketball are set to `schedule`, so the conference stat leaders and any opponent in a Head to head have faces (about 300 photos a sport; the first run is a few minutes longer, and later runs download only new ones). ESPN has few or no photos for small schools (Bethel, Christian Brothers), so those players still show a jersey number. The report counts them in a note and does not list them. Football stays on `home`: it would be about 1,200 photos. Each cutout is `assets/headshots/<player id>.webp`, 400 x 300, cropped from the top of the player, and the player's `headshot.cutout` points at it. The player card and leader templates (Phase 3) will use it where there is one and fall back to a jersey number and logo where there is not.

- **ESPN's photos** are already cut out (transparent background), so they are only cropped. ESPN has them for men's and women's basketball and football. Baseball, softball, volleyball and soccer have none, so those players have no headshot until you add photos by hand (above, or Phase 2 step 6).
- **Your own photo** (`config/manual/headshots/`, named in the CSV) wins over ESPN's. If it has a background, rembg removes it. The Season setup workflow installs rembg only when that folder has files.
- **A rerun downloads and cuts nothing** for a photo that has not changed. The photos as downloaded are kept on the data branch in `originals/` (not published with the site). ESPN gives no change date for a photo, so a new photo ESPN puts at the same address is not noticed; if one looks wrong, put a better one in `config/manual/headshots/`.
- **The picture step is Python** (`jobs/season/headshot.py`, with Pillow, and rembg for photos with a background). To run it on your own computer: `python3 -m pip install pillow`. Change the crop and the cutouts are all made again, because `CUTOUT_VERSION` in `jobs/season/headshots.ts` goes up with it.
- rembg's default model is a 1 GB download with a non-commercial license, so `headshot.py` names a small Apache-licensed one (`u2net_human_seg`, 176 MB) instead.
- A photo that cannot be downloaded or read is a warning in the season report and that player has no cutout. It never fails the run.

## The season report: gaps and the crosswalk

Each Season setup run ends with a report (`season/<season>-<sport>.report.json` on the data branch, and the run's summary). Two parts are for a person to act on.

- **Headshot gaps.** One warning per sport, `headshots_missing`, names every WKU player with no headshot ("2 of 100 Western Kentucky players have no headshot: ..."). The note above it counts them. Fix a gap by putting a photo in `config/manual/headshots/` and naming it in the sport's CSV. A sport with no photo source at all (baseball, softball) shows every player in that one line.
- **Crosswalk confirmation.** The crosswalk ties ESPN's team ids to our own team ids, and a wrong tie puts one school's games or players on another. Season setup writes `season/<season>-crosswalk.csv` (open it in Excel): one row per team and sport, with ESPN's id, our id, the school and a `confirm as` key such as `football:48`. Check that each school is right, then add the keys you checked to `"confirmed"` in `config/teams.json`. The report counts the teams still unconfirmed. Pinned teams (WKU) count as confirmed. The report also warns when two of our teams share one ESPN id, and when a confirmed key matches no team.

## Baseball and softball

Both are out of season (`inSeason: false`) until ESPN posts the 2027 season. What to expect and what to do:

- **The roster is last season's.** Until ESPN posts the new one it serves the old list, and some of its entries are duplicates (the same person twice) with every position "UN". Season setup says so: a `roster_stale` warning, a `roster_duplicates` warning naming the duplicates, and positions left empty instead of "UN". To use your own roster instead, set `"rosters": "manual"` for the sport in `config/scope.json` and fill in `config/manual/baseball.csv` or `softball.csv` (see `config/manual/README.md`, including `remove` for someone who left).
- **No player stats yet, and no source for them.** ESPN has no individual stats for college baseball or softball, stats.ncaa.org answers 403 to GitHub's servers (so no adapter is built, per the rule for sources the job cannot reach), and ncaa-api only has national top-250 lists, which hold one WKU player and a few from the conference, so they cannot make team or conference leader lists. Baseball and softball therefore have no stat lines or leader lists. Revisit if Athletics or the conference provides a stats file.
- **Standings** come from ESPN's team records once the season starts (ncaa-api returns an error for both sports; retest in season).
- **When ESPN posts 2027:** rerun Season setup for each, check the warnings are gone, set `inSeason` to `true`, and set `rosters` back to `espn` if you had set it to `manual`.

## Season stats, leaders and NCAA.com standings

Both run inside the weekly pull. Neither can stop it: a problem becomes a warning in the report.

- **Standings from NCAA.com** (men's and women's basketball, football). Read from the public `ncaa-api` instance, `https://ncaa-api.henrygd.me`. Which feed and which conference to read is `ncaa` in `config/scope.json`. ESPN's table stays the source when it has one; NCAA.com is the check (`standings_disagree` warns when the two overall records differ) and the only source for football. Volleyball, baseball, softball and soccer return an error from that feed, so they have no `ncaa` entry. To run your own copy instead, start `docker run --rm -p 3000:3000 henrygd/ncaa-api` and set `NCAA_API_URL=http://localhost:3000`.
- **School names.** NCAA.com writes "Western Ky." where ESPN says "Western Kentucky". The job matches them by name (abbreviations like St. and Ky. are expanded) and reports any it cannot match as `ncaa_unmatched`. Fix one by adding it to `ncaaNames` in `config/teams.json`: `"ncaaNames": { "Kennesaw St.": "kennesaw-state" }`, NCAA.com's spelling on the left, our team id on the right.
- **Player season stats** (men's and women's basketball, football). One ESPN request per player on a conference team: about 140 players per basketball sport (about 1.5 minutes) and about 1,200 for football (about 10 minutes). **This comes from ESPN, not ncaa-api** (ncaa-api has no per-player season stats). A player ESPN has no line for has not played; that is counted in the notes, not warned. Which stats exist and how they print is `config/stats/<sport>.json`.
- **Leader lists.** Built from those stats, for WKU's team and for the conference, top 10 each. Which lists to build is `statCategories` in `config/scope.json`. Percentage leaders need a minimum number of attempts per game (set per list in the stats file) so a player with one shot does not lead the conference.

Football's stats are passing, rushing, receiving, tackling, sacks, interceptions and points; its leader lists skip anyone with none of the stat. **Volleyball has no player stats yet**: ESPN has no volleyball roster, so there are no player ids to look up. They wait for the manual roster (Phase 2 step 5/6). Not built yet: soccer, baseball and softball stats, and national leaders.

**Key stats for cards.** `config/stats/<sport>.json` also says which stats the Player card and Head to head show (`cards`, most important first, for the season and for one game), how one game's stats print (`gameStats`, read from ESPN's box score), and which way is better when two players are compared (`better`, high unless it says low: turnovers, interceptions thrown, fumbles). Football sorts players by roster position (`groups`): quarterbacks, running backs, receivers and tight ends, defense, kickers and punters. A lineman or long snapper is in no group and gets a card with no stat row. ESPN lists some punters as `PK`: put the right position for that player in `config/manual/football.csv`. A mistyped key in any of this stops the job with a message naming it.

**Game stats (box scores).** For each sport with `gameStatsGames` above 0 in `config/scope.json` (men's and women's basketball and football, 3 each), the weekly pull reads the box score of WKU's latest finished games and of each conference team's latest game, one request per game, about 13 more per sport. A box score lists both teams, so it also covers the opponent. Each player who played gets one stat line for that game (`scope: game`, tied to the game's id). Players the season data does not have, such as a non-conference opponent's roster, are put in the snapshot's `guestPlayers` with a name, number and position and no headshot (football's box score has no position). A player who did not play has no line, and a football player with no row in a category (no carries) has no value for it, not a zero. To keep more history, raise `gameStatsGames`: it is one number, at about 12 more requests per sport for a whole season.

**How much of the season is kept.** The snapshot holds each sport's last `pastGames` finals and next `upcomingGames` for WKU (`config/scope.json`). Football and volleyball are set to keep the whole season (20 and 40) so the demo shows everything this year. Basketball keeps 8.

## The weekly pull (automatic, Friday 10:00 UTC)

One run pulls **every sport in season** into one snapshot. A sport is in season unless its entry in `config/scope.json` has `"inSeason": false`; flip that at the end of a sport's season and back at the start of the next. Season setup must have been run for each sport first. If any one sport cannot be pulled, nothing is published and the run reports which sport failed, so the app keeps showing the previous week for all of them.

The run writes `snapshots/<week>-<time>.json`, its report, `latest.json` and `last-run.json` to the data branch, then deploys Pages.

- **Off-season:** set the repository variable `WEEKLY_PAUSED` to `true`. Set it back to `false` (or delete it) to resume. Running the workflow by hand still works.
- **If ESPN fails:** `latest.json` is not touched, so the app keeps showing the previous week. `last-run.json` carries the reason and the app shows it in a banner. You get an email and GitHub marks the run failed.
- **If the data has errors** (for example a final game with no score): the snapshot is published so the producer can correct it in the app, and you get an email. Warnings do not send email.
- Snapshots are never edited after they are written.
- **After a successful pull, the Smoke render workflow runs by itself.** It draws every template from the new snapshot and attaches the pictures and a report to its run (Actions, Smoke render, Artifacts `smoke-render`). Skipped means the snapshot had nothing for that template (for example no box score yet), failed means a template could not draw the real data. See docs/screenshots.md.

### What the pull checks

Every run applies these rules. An **error** means a graphic built from the data could be wrong on air, and sends an email. A **warning** is worth a look and waits in the app. Nothing here stops the snapshot from being published except a failed ESPN pull.

| Rule                                                                                  | Level                             | Meaning                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `no_home_games`, `final_no_score`                                                     | error                             | WKU has no games, or a final game has no score                                                                                                                                                   |
| `no_record`                                                                           | error for WKU, warning for others | A team has no win-loss record (non-Division I opponents are skipped, that is normal)                                                                                                             |
| `game_stats_failed`, `game_stats_empty`, `game_stats_mismatch`, `game_stats_unmapped` | warning                           | A box score could not be read, has no players yet, has basketball points that do not add up to the final score, or has a team that is not in the season data. Only that game's stats are missing |
| `stale_scheduled`                                                                     | warning                           | A game is still "scheduled" a day after it started                                                                                                                                               |
| `unmapped_team`                                                                       | warning                           | A team ESPN shows is not in the season data, so its games were left out: run season setup                                                                                                        |
| `standings_no_home`, `standings_row_impossible`, `standings_unbalanced`               | warning                           | The table does not include WKU, shows more conference games than games, or its conference wins and losses do not match                                                                           |
| `standings_disagree`                                                                  | warning                           | ESPN's and NCAA.com's overall records differ                                                                                                                                                     |
| `headshot_check`                                                                      | warning                           | WKU players still have no cutout after the weekly check below                                                                                                                                    |

**Weekly headshot check.** Once a week the pull looks at the players season setup listed as having no cutout. If ESPN has posted a photo, or a file named in the manual CSV has arrived, it is made into a cutout and the season data moves to its next revision. Players still without one are counted in the report and named in the season report from season setup. This is the only part of the weekly pull that downloads pictures, and a second run the same day downloads none.

**The same day twice.** A second run on the same day makes no repeat downloads: season setup skips every logo and photo it already has, the weekly pull downloads no pictures, and the headshot check does not ask twice in one week. The second run still writes its own snapshot, because the scores may have changed. This is tested in `jobs/weekly/rerun.test.ts`.

### Which source wins, field by field

The jobs merge sources in this order. The first one that has the field wins, and every value carries where it came from (`prov`), so the app can show it.

| Data                                               | Order                                                                                                                                                                                        |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Games, scores, status, times                       | ESPN scoreboard (newest) over ESPN's team schedule                                                                                                                                           |
| Win-loss records (overall, conference, home, away) | ESPN team pages                                                                                                                                                                              |
| Conference standings                               | Built from those records. NCAA.com is the check (`standings_disagree`) and the only source for football. Volleyball is ordered by overall record, since ESPN has no conference record for it |
| Roster fields                                      | ESPN, then the manual CSV (`config/manual/<sport>.csv`, a filled cell wins)                                                                                                                  |
| Headshots                                          | A photo named in the manual CSV, then ESPN's photo                                                                                                                                           |
| Player season stats and leader lists               | ESPN's core API                                                                                                                                                                              |
| Player stats for one game                          | ESPN's box score (game summary)                                                                                                                                                              |
| Team names, colors, logos                          | `config/teams.json` (names and `colors`), then ESPN                                                                                                                                          |
| Anything the producer fixes in the app             | Wins over all of the above (the app's overrides arrive in Phase 4)                                                                                                                           |

**Departure from the plan.** The plan says NCAA first for WKU's records, with the conference site as a tie-break. The jobs use ESPN first and NCAA.com as the check, because NCAA.com cannot serve volleyball, baseball, softball or soccer and its basketball and football tables come from a copy we do not run. The conference site (conferenceusa.com) returns 403 to cloud servers, so no adapter was built.

### The summary email

After every pull, `.github/scripts/send-mail.sh` sends the summary: what happened, the week, the error and warning counts, the first 20 of each, the notes, and a link to the run on GitHub.

- **When.** By default only when the pull failed or has errors. Set the repository variable `MAIL_ALWAYS` to `true` (Settings, Secrets and variables, Actions, Variables) to also get one every Friday as confirmation.
- **Secrets** (Settings, Secrets and variables, Actions, Secrets): `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`, `MAIL_TO` (several addresses separated by commas) and, only if the server does not use port 465, `SMTP_PORT`. Without `SMTP_HOST` or `MAIL_TO` the step says so and does nothing.
- **Test it.** Run **Weekly pull** by hand with `MAIL_ALWAYS` set to `true`. The email step should print `Email sent.` and a message arrives.
- **If sending fails** the run shows an error naming the secrets to check, but the pull's own result is not changed and Pages still deploys.

### Is the data good enough? (Phase 2's check)

```bash
npm run check:data -- --data data
```

Reads the data folder, makes no requests, and prints PASS, FAIL or NOTE per sport: a valid snapshot, WKU games, a record for every conference team, every WKU opponent in the season data, standings, season stats and leader lists where the sport has them, the WKU roster, and the baseball preseason roster. A NOTE is a known gap (for example volleyball's empty roster before the manual CSV is filled in). Any FAIL makes it exit 1.

## Running locally

```bash
npm ci
NODE_USE_ENV_PROXY=1 npm run season -- --sport mbb --data data   # NODE_USE_ENV_PROXY only behind a proxy
NODE_USE_ENV_PROXY=1 npm run weekly -- --data data            # every sport in season; add --sport wbb for one
```

`npm run record:espn` re-records the test fixtures from the live site. Review the diff before committing.
