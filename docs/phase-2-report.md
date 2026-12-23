# Phase 2 report: data pipeline

Written 2026-12-06. All eight steps are built and pushed. This report says what was built, how each
"done when" criterion was verified, what was **not** verified, and what needs a person.

## The short version

One weekly run now puts every sport in season into one valid snapshot: WKU, every Conference USA
team and every WKU opponent, with full season stats and leader lists for men's basketball, women's
basketball and football, and the baseball preseason roster in the season data. A second run on the
same day downloads nothing it already has.

**The criterion is met for the sports that have a source.** Four things are not: player stats for
volleyball and women's soccer, soccer standings, and any baseball or softball stats. None of these
can be fixed in code today (see "Known gaps"). Volleyball and soccer rosters wait for the CSV only you
can fill in.

## What you need to do next, in order

1. **Run Weekly pull on GitHub** (Actions, Weekly pull, Run workflow). The data branch still has the
   run from before Phase 2's later steps: it has no football stats or leaders. A fresh run fixes that
   (I checked by running the new code on a copy of the data branch, see criterion 1). It takes longer
   than before, about 12 minutes, because football stats are about 1,200 requests.
2. **Add the SMTP secrets** (list in docs/runbook-data.md) and test: set the repository variable
   `MAIL_ALWAYS` to `true`, run Weekly pull, and look for `Email sent.` in the log.
3. **Decide the email rule.** Right now you get an email only on a failure or an error. Do you want
   one every Friday as confirmation (`MAIL_ALWAYS` stays `true`) or only when something is wrong?
4. **Approve the template screenshots** from Phase 1 (Actions, Approve screenshots, type `APPROVE`).
5. **Fill in `config/manual/volleyball.csv` and `wsoccer.csv`** (and `baseball.csv`, `softball.csv`
   when you want to correct them) whenever you have the rosters. Volleyball player stats still need
   the volleyball roster.
6. **When a season ends,** set `inSeason` to `false` for that sport in `config/scope.json`, and
   `true` again when the next one starts. Baseball and softball: rerun Season setup once ESPN posts
   2027, then set `inSeason` to `true`.
7. Still open from Phase 1: WKU colors and on-air name, the real OBS and switcher test.

## Acceptance criteria

| #   | Criterion                                                                                              | Status                             | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------ | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | One real weekly run produces a valid snapshot for every sport in season                                | **Met**                            | The new weekly pull ran live over a copy of the data branch for all five sports in season (men's and women's basketball, football, volleyball, women's soccer; baseball and softball are out of season): 0 errors, 2 warnings (two non-Division I opponents with no logo). `npm run check:data` on the result prints PASSED. That ran in a cloud container, not on GitHub: the run on GitHub is step 1 above.                                                               |
| 2   | ...covering WKU, every conference team and every non-conference opponent                               | **Met**                            | The data check asks, per sport: WKU has games; all 10 Conference USA teams have a record; every WKU opponent is in the season data (basketball 16, football 12, volleyball 20, soccer 7). Opponents that are not Division I have no record on ESPN, which is normal and not counted as a gap.                                                                                                                                                                               |
| 3   | Full season stats for basketball                                                                       | **Met**                            | Men's basketball: 142 player lines (all 14 WKU players), 8 team and 8 conference leader lists. Women's: 138 lines (13 of 14 WKU players, the other has not played), 16 leader lists. Football went further: 584 lines and 24 leader lists.                                                                                                                                                                                                                                  |
| 4   | The baseball preseason roster is loaded by season setup                                                | **Met**                            | 100 players on the WKU baseball roster in the season data. It is last season's, because ESPN has not posted 2027, and season setup says so (`roster_stale`) and flags duplicates.                                                                                                                                                                                                                                                                                           |
| 5   | A second run the same day makes no repeat downloads                                                    | **Met in tests; not counted live** | `jobs/weekly/rerun.test.ts` runs season setup with headshots twice and the weekly pull twice, with a client that records every picture download: the first season run downloads over 30 files, the second and both weekly pulls download none, and the two snapshots say the same thing. A live second pull the same day also published with 0 errors, and its headshot check did not ask ESPN again. The live download counts were not measured, so the test is the proof. |
| 6   | Adapters each have unit tests on recorded responses, never the live site                               | **Met**                            | ESPN, NCAA.com, manual CSV and the cutout step run against fixtures in `fixtures/`. `npm run check`: 439 tests pass, 1 skipped (the rembg test, which needs a 176 MB model; it passed when run with rembg installed).                                                                                                                                                                                                                                                       |
| 7   | Season setup complete: headshots, cutouts, crops, gap report, crosswalk confirmation                   | **Met**                            | Steps 5a to 5c. Live: 98 of 100 football players, and 14 of 14 in each basketball sport, have a cutout. The season report lists who has none and writes the crosswalk table.                                                                                                                                                                                                                                                                                                |
| 8   | Weekly pull complete: merge, validation rules, report.json, summary email, headshot gap check          | **Met**                            | Step 8. Merge order is in docs/runbook-data.md. The email was tested by sending through the real `send-mail.sh` to a local SMTP server with TLS (`jobs/weekly/mail.test.ts`). **Not tested against your real mail server**, which needs the secrets.                                                                                                                                                                                                                        |
| 9   | Adapter order: ESPN, NCAA through ncaa-api, WKU Athletics, manual CSV, conference site, stats.ncaa.org | **Partly met**                     | ESPN, ncaa-api and manual CSV are built. WKU Athletics (wkusports.com) and the conference site (conferenceusa.com) return 403 to cloud servers, and stats.ncaa.org returns 403 too. No adapter was built against a source the job cannot reach. You chose the manual CSV for WKU rosters and photos.                                                                                                                                                                        |

## What was built, by step

1. First GitHub run and fixes: Pages serves the control page with real data.
2. Team colors: graphics use each team's own color as is, with an override in `config/teams.json`.
3. All seven sports through season setup and the weekly pull, one snapshot for all in season.
4. NCAA.com standings (basketball, football) and season stats and leaders from ESPN (basketball, football).
5. Manual roster CSV, headshots (ESPN photo or your own, cropped 400 x 300, WebP; rembg only for opaque photos), headshot gap list, crosswalk table.
6. Decided: manual CSV for volleyball, soccer, baseball and softball rosters and photos.
7. Baseball and softball: roster checks and CSV templates. No stats source exists.
8. Weekly pull finished: standings checks, the weekly headshot check, the email (run link, `MAIL_ALWAYS`, readable failure), merge order, same-day rerun test, and `npm run check:data`.

## Known gaps

- **Volleyball and women's soccer player stats.** ESPN has no roster for them, so there are no player ids to ask for. They will work once the CSV has ids, and only if ESPN has stats for those ids, which is not checked.
- **Women's soccer standings.** ESPN returns none and ncaa-api returns an error. Retest in season.
- **Volleyball standings** are ordered by overall record, because ESPN gives no conference record for it.
- **Baseball and softball stats and leaders.** ESPN has no individual stats for either, stats.ncaa.org blocks us, and ncaa-api has national top-250 lists only. Nothing to build until a source appears.
- **Nicknames and pronunciations** need new fields on the player, which is a schema change for you to approve first.
- **Photo swaps at the same address** are not noticed by the weekly check. A changed photo shows up when season setup is next run.
- **Headshots** are made only for WKU's players unless `headshots` in `config/scope.json` says `conference` or `schedule`.
- **Season data keeps old conference labels** for a team that left the conference.
- **Failed sport.** If ESPN fails for one sport, the whole weekly run fails and the app keeps last week's data for all of them. Carrying the old data forward for just that sport is a decision for you.
- **ncaa-api** is the public copy. Self-hosting is documented, not wired into the workflow.
- **Node 20 notices** in GitHub Actions are warnings. Bumping the action versions is a small separate task.
- **`inSeason`** for football and soccer will need flipping when their seasons end.

## Open questions for you

- Email every Friday, or only when something is wrong?
- When a sport's ESPN pull fails, should the run carry that sport's previous week forward and publish the rest?
- WKU colors and on-air name (still taken from ESPN).

Phase 3 (the other nine templates) starts when you say go.
