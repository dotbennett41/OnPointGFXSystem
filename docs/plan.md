# The Extra Point Graphics System: Build Plan v2

Dec 4, 2026 · Drew

## Overview

Build a free sports graphics system for The Extra Point, WKU's weekly student sports show. Graphics are HTML templates bound to teams, players and games, filled from a locked weekly data snapshot, taken to air with one key press by a student crew. It replaces hand-typed graphics with graphics that fill themselves, at no recurring cost to the program.

The design borrows one idea from Vizrt and Ross: a graphic is bound to a team, a player or a game, not to a text box. Swap the team and its logo, colors, record and stats follow. The look is a separate theme layer, so the engine is built once and the show's brand is applied on top.

The system has three parts. A **season setup job**, run by a student once per sport when rosters post, builds the team crosswalk, rosters, logos and headshots. A **weekly pull**, run automatically every Friday morning, writes one locked snapshot of results, standings, schedules, records and stats. A **control app** in the browser lets the producer review the data, build a rundown and run the show, with output to the switcher through a program-owned graphics PC.

The build runs on real data from the first week. Phase 1 is a working skeleton that takes a real men's basketball final score to a real switcher. Handoff targets late January or February 2027, during basketball season (decided 2026-12-22; it was August to October 2027).

## What changed from v1

Nine decisions were revised in the Dec 4, 2026 review. Everything else in v1 stands.

| Area | v1 | v2 | Why |
| --- | --- | --- | --- |
| Renderer | Custom Canvas 2D engine with its own text layout and timeline | HTML and CSS templates with a small TypeScript binding layer | Canvas meant writing text layout, wrapping, fonts and animation from scratch, about half the build, in the part students can least maintain. The browser already does all of it. |
| Output path | Second browser window over HDMI, key and fill from two windows | Program-owned graphics PC running OBS, browser source with alpha, NDI or DeckLink key and fill to the switcher. HDMI chroma key stays as the fallback. | Two browser windows on two displays do not stay frame-locked. True alpha from one source removes the problem. |
| The "nothing installed" rule | Applied to the whole system | Applies to the control-room PC only. The graphics PC is owned by the program and can run installed software. | The constraint came from the wrong machine. |
| Headshots and rosters | Fetched by the weekly pull | Fetched by a separate season setup job, run once per sport when rosters post. The weekly pull only fills gaps. | Rosters change once a season. The weekly job gets faster and loses its most fragile step. |
| Stat scope | Full stat graphics for all seven sports | Full stats for football, both basketballs and baseball. Scores, records, schedules and standings for softball, volleyball and soccer, with their stats in V1.5. | Those three depend entirely on the most fragile scraper and carry the least airtime. |
| Phase order | Fixture-driven skeleton first, real data in Phase 2, hardware in Phase 6 | Technical spikes in Phase 0. Phase 1 is a walking skeleton on real basketball data to a real switcher. | The risky assumptions were being tested last. |
| Local state | Browser IndexedDB with manual export | A state file in a folder the producer picks, written live. Export becomes a convenience. | Lab PCs often wipe browser storage on reboot. |
| Rundown subjects | Fixed entity ids | A concrete id or a resolver such as "WKU's last football game" | The show template must fill itself each week. |
| Agent instructions | A section of the plan | An appendix here, copied to AGENTS.md in the repo | The advisor reads the plan. The agent reads the repo. |

Smaller changes: Esc semantics defined per layer, number keys replaced with a type-and-Enter jump, face detection dropped from headshot cropping, assets stored as WebP at 400 px, the DST cron scheme replaced with a fixed 10:00 UTC run, email as the only notification channel, two GitHub org owners instead of one, GitHub Education for a private repo with Pages, and screenshot tests pinned to CI.

## Goals

- **No typing for data.** Scores, records, standings, rosters and stats come from the snapshot. Students type only what no feed has: talent names, topics, quotes.
- **Built for a weekly show.** One automatic pull every Friday morning, a locked snapshot for the whole production, manual override on every field.
- **Nothing installed on the control-room PC.** The producer's and operator's screens run in Chrome or Edge from a bookmark. The only installed software lives on a graphics PC the program owns.
- **Students can run it and inherit it.** One-page operator guide, plain HTML, CSS and TypeScript, accounts owned by the program, not by the builder.
- **The look is swappable.** A neutral default theme ships first. The Extra Point theme, built on the current logo, follows.
- **Real data from the first week.** No phase ships on fixtures alone.

## Non-goals for V1

- Live in-game data during a broadcast. The show is weekly recap and preview.
- 3D graphics, augmented reality or virtual sets.
- A commercial product. This is a donation to the program.
- Replacing the switcher, video playback or audio.
- Season stat graphics for softball, volleyball and women's soccer. Scores, records, schedules and standings for those sports are in V1. Their stats are the first V1.5 item.
- AI-generated graphics at show time. AI is used to build the system, not to run it.
- A new show logo. The refresh is deferred and the theme layer makes it a later drop-in.

## Success criteria

- A student who has never seen the system builds and runs a 10-graphic rundown after one 30-minute training.
- On a normal Friday, the producer goes from opening the app to a show-ready rundown in under 20 minutes.
- The Friday pull succeeds without human help in at least 9 of 10 weeks, and a failed pull never blocks the show.
- Every V1 template renders correctly with real data, with missing data, and with the longest school and player names in the conference.
- Recurring cost to the program is $0. One-time hardware, if any, is under $500.
- The faculty advisor and one student lead can run season setup, fix a data error and update the system without the original builder.

## Decisions and assumptions

Settled on Dec 4, 2026. Items 6 and 7 are assumptions to confirm in Phase 0 before any code is written.

| # | Question | Decision |
| --- | --- | --- |
| 1 | Use an existing graphics system or build one? | Build it. Templates are HTML and CSS rendered in the browser. No commercial CG system. |
| 2 | How do graphics reach the switcher? | Preferred: a program-owned graphics PC runs OBS with the output page as a browser source and sends true alpha to the switcher by NDI or DeckLink key and fill. Fallback: a browser window over HDMI with chroma key. Chosen in Phase 0 by what the switcher accepts. |
| 3 | Which sports? | Seven: football, men's and women's basketball, baseball, softball, volleyball, women's soccer. Full stat graphics for the first four in V1. WKU dropped men's soccer in 2008. |
| 4 | Where is the show distributed? | Campus channel and YouTube. |
| 5 | Conference? | Conference USA. Membership lives in config and is reviewed each season. |
| 6 | Student media AI policy? | Assumed allowed for development. Confirm with the faculty advisor. Nothing uses AI at show time. |
| 7 | Can the program own a graphics PC that runs installed software? | Assumed yes, the best case. The control-room PC stays untouched. If no, the fallback output path applies and the state file moves to a cloud folder. |
| 8 | Who owns the system after handoff? | The faculty advisor and one department or IT role account own the GitHub organization. A student graphics lead is named each year. |
| 9 | Where do rosters, headshots and logos come from? | Scraped from public sites by the season setup job, WKU headshots included. Official files from Athletics can replace the WKU adapter later. |
| 10 | New show logo in V1? | No. V1 uses the current Extra Point logo. |
| 11 | Launch order? | Basketball first, with handoff in late January or February 2027. Baseball and softball follow in March, and football in August 2027, run by the crew. |
| 12 | Can the show be built in one room and played out from another? | Yes. The producer builds and presses Publish in the build room. The control room presses Load. Quick fixes are made locally in the control room. See Two rooms: Publish and Load. |

One item sits with the builder, not WKU: confirm that a personal-time donation to an alma mater fits the builder's employer's outside-activity policy before announcing the project.

## Phase 0: questions and spikes before code

Phase 0 is one to two weeks of human work plus four short technical tests. No Phase 1 code starts until every item is answered.

**Questions for the advisor and the control room**

- [x] AI policy for development confirmed (decision 6).
- [x] Switcher make and model, and which of these it accepts: NDI with alpha, SDI or HDMI key and fill, HDMI chroma key only.
- [x] A graphics PC the program owns or can buy, with Windows, one free display or network port to the switcher, and permission to install OBS (decision 7).
- [x] On the control-room PC: current Chrome or Edge, reaches GitHub Pages, and whether browser site data survives a reboot.
- [x] Where the show is built and where it plays out. Whether both PCs can open the same shared folder, and whether they can reach each other on the network. Decides how Publish and Load travel.
- [x] A program-owned mailbox the weekly job can send from over SMTP, and the producer's and student lead's addresses for the summary. Confirm with WKU IT whether an app password or a relay is allowed.
- [x] Three recent episodes watched. Every graphic listed with how often it appears and what data it needs. V1 template list adjusted.
- [x] GitHub organization created and owned by the program, with two owners. The builder is a member. GitHub Education applied for if the repo must be private.

**Spikes, one afternoon each, results written into docs/spikes/**

1. **Sources from a runner.** A throwaway GitHub Actions workflow fetches one page or endpoint from each source: ESPN site API, ESPN core API, ncaa.com through the henrygd wrapper, stats.ncaa.org, wkusports.com, conferenceusa.com. Record status codes and whether a bot challenge appears. Any source that blocks datacenter traffic gets a plan before Phase 2: a different endpoint, a slower rate, or manual CSV.
2. **ESPN coverage for the thin sports.** Confirm which of softball, volleyball and women's soccer have scoreboards, schedules, rosters and standings in the ESPN JSON. Write down the league codes that work.
3. **Output path.** On any PC with OBS: open a test page with a transparent background as a browser source, animate a box, send it as NDI with alpha and, if hardware is available, as DeckLink key and fill. Confirm clean edges on a receiving switcher or on OBS's own preview over a checkerboard. If no graphics PC exists yet, also test the HDMI chroma key fallback from a laptop.
4. **Control-room browser policy.** On the actual control PC: open a page, store data in IndexedDB and with the File System Access API, reboot, check what survived. Check that a second window can be opened and that pop-ups from the site are allowed.

Done when every box is ticked, the output path is chosen, the template list is confirmed, and the repo exists under the program's organization.

## Users and the Friday workflow

Four roles. One student can hold several on a small crew.

| Role | Who | What they do in the system |
| --- | --- | --- |
| Operator | Student technical director or graphics operator | Runs Live mode: cues graphics, takes them to air, clears them. Makes quick local fixes. A graphic on air changes only when the operator presses U. |
| Graphics producer | Student producer | Reviews Friday's data, fixes gaps, builds the episode rundown, writes manual text. |
| Student graphics lead | Named each year, with faculty backup | Runs season setup when rosters post, edits themes, adjusts templates, fixes an adapter when a source breaks. |
| Admin | Faculty advisor | Owns the GitHub organization, the scheduled jobs and the spring handoff. |

**Season rhythm.** When a sport's roster posts, the student lead runs Season setup for that sport from the GitHub Actions page: football, volleyball and soccer in August, basketball in October, baseball and softball in January. It takes a few minutes and writes a report of players with no photo.

**Weekly rhythm**

1. **Friday, 10:00 UTC.** The weekly pull writes last week's results, current standings, upcoming schedules, records and season stats into one locked snapshot, plus a data report of anything missing or suspicious. It also checks once for a headshot for any player in scope who has none.
2. **Friday morning, before the build.** The producer opens the control app. The Review screen shows the report: red for missing required data, amber for likely errors. They fix or override anything flagged. Overrides are saved separately and never touched by the next pull.
3. **Rundown build.** The producer starts from the show template, which fills itself for the current week, or from a blank rundown. Each item is a template plus a subject. Items with missing data warn before air, not during it. When the rundown is ready the producer presses Publish, and the control room loads that version.
4. **Rehearsal.** The operator steps through the rundown with output live to the switcher and checks every graphic once.
5. **Show.** Enter takes the next graphic. Esc clears the last-taken layer. Quick fixes are made in the control room and appear on the next take, or on the on-air graphic when the operator presses U. Bigger changes are made in the build room and published as a new version.
6. **After the show.** The rundown is saved with the episode. The state file is already on disk, so nothing else is needed.

If the Friday pull fails, the app opens last week's snapshot with a banner saying so, and every field stays editable.

## System architecture

Two jobs in GitHub Actions produce the data. One web app, served from GitHub Pages, consumes it. One output page, inside OBS on the graphics PC, draws it for the switcher. Data flows one way, from sources to snapshot to screen, and the app never edits the snapshot. It keeps overrides in a local state file and applies them on top.

*Diagram: system architecture, 2 jobs, 1 site, 2 PCs, 1 switcher. Not exported. See the original plan document for the drawing.*

The control app and the output page share one messaging protocol. Over BroadcastChannel when both run in one browser, over the bridge's WebSocket when the output lives in OBS.

**Components**

1. **Season setup job.** Node scripts in GitHub Actions, run by hand with a sport and season as inputs. Builds the team crosswalk, pulls rosters, logos, colors and headshots, runs cutouts and crops, and commits assets and a season report. Safe to rerun. Only fetches files whose URL or hash changed.
2. **Weekly pull job.** Node scripts in GitHub Actions, on a Friday schedule and by hand. Pulls results, standings, schedules, records and stats, merges by source priority, validates, writes the snapshot and report.json, redeploys Pages, and emails a summary to the producer.
3. **Published site.** GitHub Pages serves the web app, the current snapshot, report.json and all assets. A service worker caches the app, the snapshot and logos so the app runs without internet. Headshots are fetched when a rundown item references them.
4. **Control app.** Review, Rundown and Live screens, opened from a bookmark in Chrome or Edge on the control-room PC. Preact plus Vite.
5. **Local state.** Overrides, rundowns and the cached snapshot live in a state file in a folder the producer picks, such as a program OneDrive folder, written through the File System Access API. IndexedDB is a cache, never the source of truth.
6. **Output page.** A framework-free page that draws templates on a 1920 by 1080 transparent stage with the active theme. Runs as a browser source in OBS on the graphics PC. In the fallback setup it runs as a full-screen Chrome window instead.
7. **Messaging.** A small transport-agnostic protocol between control and output. Over BroadcastChannel when both run in the same browser. Over a WebSocket served by a tiny local bridge on the graphics PC when the output lives in OBS. Same messages either way.
8. **Templates and themes.** Templates define structure, bindings and fallbacks in HTML, CSS and a binding function. Themes define the look as CSS custom properties and assets. Both load into the output page and into the control app's previews.
9. **Switcher path.** OBS sends NDI with alpha, or DeckLink key and fill, to the switcher. Fallback: HDMI with chroma key.

## Data sources

No official, free NCAA API exists, so the pipeline combines unofficial sources behind one adapter each. If one breaks, only that adapter changes, and every field can still be overridden by hand. Spike 1 in Phase 0 confirms each source answers from a GitHub Actions runner before any adapter is written.

| Source | Access | Used for | Job | Notes |
| --- | --- | --- | --- | --- |
| ESPN site and core APIs | Public JSON, no key, undocumented | Team metadata, colors, logos, rosters, headshot links, schedules, scoreboards | Both | Strong for football, basketball and baseball. Coverage for softball, volleyball and soccer confirmed in spike 2. Endpoints can change without notice. |
| NCAA.com through henrygd/ncaa-api | Free, MIT licensed, self-hosted inside the job | Standings, rankings, stat leaders, box scores, schedules | Weekly | Mirrors ncaa.com URL paths. Run the wrapper in the workflow, not the public instance. |
| stats.ncaa.org | Public website, no API | Season stats for baseball where ESPN is thin, and for softball, volleyball and soccer in V1.5 | Weekly | Scrape only. Most likely source to block or change. Builds last. |
| WKU Athletics (wkusports.com) | Public website, scraped | Official WKU rosters, bios and best WKU headshots | Season | Sidearm site. Official files from Athletics can replace this adapter later. |
| Conference USA website | Public website | Conference standings as the conference publishes them | Weekly | Used when NCAA standings disagree or lag. Sidearm site. |
| Manual CSV | Files in the repo | Walk-ons, nicknames, pronunciations, show notes, anything no source has | Both | Always wins over feeds for the fields it sets. |

**Team crosswalk.** Every team gets a stable id of our own, and a hand-verified mapping to its ESPN, NCAA and Sidearm ids in config/teams.json. Season setup proposes mappings for new opponents by name match and the Review screen asks the student lead to confirm each one. A wrong crosswalk is the most common silent data error, so it is never auto-accepted.

## Pipelines

Two jobs share one set of adapters and one schema. Both are polite clients: at most 2 requests per second per host, an identifying User-Agent with a contact address, 3 retries with backoff, and an HTTP cache so a rerun the same day does not refetch.

**Season setup job, by hand, once per sport**

1. **Inputs.** Sport and season, chosen from dropdowns on the Actions page.
2. **Scope.** Read config/scope.json for the conference and config/teams.json for the crosswalk. Add every opponent on WKU's published schedule for that sport.
3. **Crosswalk.** Match any new opponent to ESPN and NCAA ids by name. Write unconfirmed matches to the season report for confirmation.
4. **Rosters.** Pull each team's roster. WKU from wkusports.com first, then ESPN. Opponents from ESPN.
5. **Logos and colors.** SVG preferred, otherwise PNG at 500 px or larger. Colors from ESPN, then config/colors.json.
6. **Headshots.** Download only files whose URL or hash changed. Remove the background with rembg. Crop from the top of the alpha bounding box with a fixed ratio. Save as WebP at 400 px. No face detection.
7. **Validate and report.** Every player has a jersey number, every team has a logo, every WKU player has a headshot. Write season-report.json listing gaps.
8. **Publish.** Commit rosters and assets to the data branch and redeploy Pages.

**Weekly pull job, Fridays at 10:00 UTC and by hand**

1. **Schedule.** One cron at 10:00 UTC all year. That is 5 a.m. or 6 a.m. Eastern depending on the season, and the hour does not matter.
2. **Scope.** Sports in season, past and upcoming game counts, and stat categories from config/scope.json.
3. **Fetch.** Results, standings, schedules, records and stats for every team in scope. No images, with one exception: for any player in scope with no headshot, check once whether the school has posted one.
4. **Normalize.** Each adapter maps its source to the schema and tags every value with source and fetch time.
5. **Merge.** Per-field priority list. Example: WKU records from NCAA standings first, then ESPN. Conference standings from the conference site when NCAA disagrees.
6. **Validate.** Every scheduled game has both teams, finished games have scores, standings rows add up, no team in scope lacks a logo. Write report.json with errors, which block a graphic, and warnings.
7. **Publish.** Commit the snapshot and report to the data branch. Redeploy Pages. The control app loads the newest snapshot on launch.
8. **Notify.** Email one summary to the producer and the student lead: counts, errors, warnings, and a link to the run. It is sent over SMTP from a program-owned mailbox, with the login stored in GitHub Actions secrets. GitHub's own failed-run email is a backstop if the job itself crashes before it can send.

**Rerun on demand.** After a Thursday night game goes final, the producer presses Refresh data in the control app, which opens the Actions page. One click runs the weekly pull. A few minutes later the app offers to load the new snapshot. Overrides survive.

## Data model and snapshot schema

Everything a graphic shows comes from the season data, one weekly snapshot and the override layer. Templates never read source data. The schema is defined once in TypeScript with zod, so the same definition validates job output, types the app and documents the format.

**Entities**

| Entity | Key fields | Notes |
| --- | --- | --- |
| Team | id, school, shortName, abbrev, mascot, conference, colors.primary, colors.secondary, logos.primary, logos.onDark, logos.onLight, sourceIds | id is our own stable slug such as wku or liberty. sourceIds holds ESPN, NCAA and Sidearm ids. Season data. |
| Player | id, teamId, sport, season, firstName, lastName, displayName, jersey, position, classYear, hometown, height, headshot.cutout, headshot.original, headshot.source | One record per player per sport per season. displayName is what graphics print. Season data. |
| Game | id, sport, date, homeTeamId, awayTeamId, status, score.home, score.away, periods, venue, broadcast, conferenceGame | status is scheduled, final, postponed or canceled. periods holds a line score when the source has one. |
| Record | teamId, sport, overall, conference, home, away, streak | Win-loss as numbers, plus ties where the sport has them. |
| Standings | sport, conference, asOf, rows\[\] of teamId, rank, records, gamesBack or points | One table per sport per conference. |
| Stat line | subject, sport, scope, stats | stats is a map of keys defined per sport in config/stats/\<sport>.json with label, short label and format. scope is season or game. |
| Leaders | sport, scope, category, rows\[\] | Top N players in a category. scope is team, conference or national. |

**Snapshot shape**

```json
{
  "meta": {
    "schemaVersion": 1,
    "week": "2027-W06",
    "generatedAt": "2027-02-12T10:04:12Z",
    "homeTeamId": "wku",
    "seasonDataVersion": "2026-27-r3",
    "sources": [{ "name": "espn", "ok": true }, { "name": "ncaa", "ok": true }],
    "errors": 0,
    "warnings": 3
  },
  "games": {}, "records": [], "standings": [], "stats": [], "leaders": []
}
```

Teams and players live in a separate season file written by season setup. The snapshot references them by id and records which season data version it was built against.

**Subjects and resolvers.** A rundown item's subject is either a concrete id or a resolver that the app evaluates against the current snapshot at load time:

| Resolver | Meaning |
| --- | --- |
| lastGame(team, sport) | The most recent final game for that team and sport |
| nextGame(team, sport) | The next scheduled game |
| lastConferenceWeek(sport) | All conference games in the past week, for Around the conference |
| standings(sport) | The conference standings table for that sport |
| leaders(sport, category, scope) | A leaders list |
| topPlayer(team, sport, category) | The team's leader in a category, for Player card |

The show template uses resolvers only. A producer can pin any item to a concrete id when the default is wrong.

**Rules**

- **Provenance on every value.** Each record carries source and fetchedAt. The Review screen shows where a value came from.
- **Overrides are a separate layer.** Edits are keyed by entity id and field path, for example players.wku-fb-0012.displayName, and stored in the state file as this week only or permanent. Permanent overrides that should reach every PC live in config/overrides.json in the repo, and the Review screen exports them in that format for the student lead to commit.
- **Missing is explicit.** A field with no data is null, never an empty string or zero. Templates decide their own fallback.
- **Stable ids.** Our ids never change when a source changes its ids.
- **Versioned.** schemaVersion increases on any breaking change, with a migration script.

## V1 graphics templates

V1 ships 12 templates at 1920 by 1080. Each is an HTML template bound to entities and must look right with full data, with missing data, and with the longest names in the conference. The Phase 0 episode inventory adjusts this list to what the show actually uses.

| # | Template | Bound to | Shows | Fallback when data is missing |
| --- | --- | --- | --- | --- |
| 1 | Corner bug | Show | Show logo, optional segment label | None needed |
| 2 | Lower third: name | Manual text | Name, title or role | None needed |
| 3 | Lower third: topic | Manual text, optional team | Topic line, optional team logo and color bar | Neutral color bar without a team |
| 4 | Final score | Game | Both logos, scores, records, final status, optional line score | Hide line score. Postponed or canceled shows that status instead of a score. |
| 5 | Around the conference | List of games | Up to 8 results in two columns, WKU's game highlighted | Fewer rows. Unplayed games show date and time. |
| 6 | Upcoming schedule | Team and sport | Next 3 to 6 opponents, dates, home or away, times, TV | Time shows TBA |
| 7 | Standings | Standings table | Rank, team, conference record, overall record, sport-specific column | Two columns above 8 rows. Highlights WKU. |
| 8 | Matchup preview | Two teams and sport | Logos, records, 3 to 4 comparison stats, date and venue | Drops any stat either team lacks. Records only if no stats. |
| 9 | Player card | Player | Headshot cutout, name, number, position, class, 3 to 6 key stats from the season, the team's most recent game or a chosen game | No headshot: large jersey number over team logo and color |
| 10 | Stat leaders | Leaders list | Top 5 with headshots or logos and the stat value | Logo in place of a missing headshot |
| 11 | Full-screen text | Manual text | Quote, stat or note, optional attribution and team | None needed |
| 12 | Head to head | Two players | Two player blocks (photo, name, team), up to 6 rows of the stats both have, the better value highlighted. Each player can be shown for the season or one game, from any team in the box scores | Only shared stats. No shared stats: not built, never goes to air |

**Stat scope per sport in V1**

| Sport | Templates 1 to 7 and 11 | Templates 8, 9, 10 and 12 |
| --- | --- | --- |
| Football | Yes | Yes |
| Men's basketball | Yes | Yes |
| Women's basketball | Yes | Yes |
| Baseball | Yes | Yes |
| Softball | Yes | V1.5 |
| Volleyball | Yes | V1.5 |
| Women's soccer | Yes | V1.5 |

For the three V1.5 sports, Matchup preview falls back to records only, Player card renders with no stat row, and Head to head cannot be built. Nothing in the templates changes when their stats arrive.

**Rules every template follows**

- **Fields are declared.** Each template has a manifest: required fields, optional fields, max rows, supported sports and the editable text fields it exposes to the producer.
- **Optional headline on every full-screen template.** Templates 4 to 11 each expose one editable headline text box, such as Week 6 Results or Around Conference USA. It is empty by default. When empty, the headline band is not drawn and the layout reclaims its space, so no template ever shows placeholder text or an empty bar. It is typed by the producer in the Rundown edit panel, never pulled from data, though the show template can prefill it for standard segments. It fits or shrinks like any other text, up to two lines, and the editor warns when the text will not fit. Editing it on air is a normal update in place.
- **Text fits or shrinks, never overflows.** A fit-text utility measures and scales down to a set minimum. Below the minimum, switch to shortName or abbrev. Test with Middle Tennessee, Louisiana Tech and a 24-character player name.
- **Team colors are checked.** When a team color sits behind text, pick white or black text by contrast ratio of at least 4.5 to 1. Swap to the secondary color when the primary is too close to the panel color.
- **Title safe.** Everything important sits inside the 90 percent title-safe area. A guide overlay toggles on in preview.
- **In, out and update.** Every template has a CSS entrance, an exit, and an update-in-place transition so a change while on air does not cut.
- **Sport-aware labels.** Labels come from config/stats/\<sport>.json, so the same standings template prints GB for baseball and PTS for soccer.
- **Chroma-safe by default.** No pure green and no large soft shadows in any template, so the fallback output path works without a redesign.

**Later, V1.5 and beyond.** Season stats for softball, volleyball and soccer. 9 by 16 versions of templates 4, 5, 7 and 9 exported as PNG from the Actions job for social. A ticker of scores. Bracket graphics. In-game graphics if the show ever goes live.

## Theme and brand system

Templates define structure and behavior. Themes define the look. Changing the brand means editing one theme folder, not any template, the same way a website restyles by swapping a stylesheet. Because templates are HTML, a theme is literally a stylesheet plus assets.

**What a theme contains**, in themes/\<name>/:

- **theme.css.** CSS custom properties for colors, type, shapes and motion. Panel, panel accent, text primary, text secondary, highlight for WKU's row, danger. Display, body and numeral font families. Corner radius, panel skew, border width, logo plate style. Entrance style, durations, easing and row stagger. Team colors are injected per graphic at render time as their own custom properties.
- **Fonts.** Free fonts under the SIL Open Font License, stored in the repo as woff2, with tabular figures for scores and stats. No font loads from the internet at show time.
- **Brand assets.** Show logo as SVG, animated open if any, optional background texture, optional sponsor slot.
- **theme.json.** Title-safe margin, default positions for the bug and lower thirds, and metadata.

Templates only ever reference tokens such as var(--panel) and var(--font-display). A lint rule fails the build if a template contains a hard-coded color, font or duration.

**Themes to ship**

1. **Studio Gray.** A deliberately plain default used for all development and testing. It proves no template depends on a specific look.
2. **The Extra Point.** Built from the show's current logo, colors and on-air style.

**Brand refresh, deferred.** The logo refresh is on hold. A future refresh is a new theme folder with no template or engine change.

## Control room app

A web page opened from a bookmark in Chrome or Edge on the control-room PC. Three screens match the Friday workflow: Review, Rundown and Live. Designed for a stressed student at 2x speed: big targets, clear states, nothing destructive within one key press.

**Review screen**

- Shows the snapshot's week, when it was pulled, the season data version, and each source's status.
- Lists every error and warning from report.json and season-report.json, grouped by sport, each with a Fix button that opens the field.
- Asks the student lead to confirm any unconfirmed team crosswalk match.
- Browse and search any team, player, game or standings table. Every field shows its value, its source and an edit box. Edits save as overrides marked this week only or permanent.
- Use my own photo on any player or team: pick a file, which is cropped and saved as a permanent override.
- Refresh data opens the Actions page that reruns the weekly pull. When the new snapshot is published, the app offers to load it, keeping overrides.
- Export permanent overrides in the config/overrides.json format for the student lead to commit.

**Rundown screen**

- A list of items. Each item is a template, a subject or resolver, and any manual text. Add with a searchable picker such as standings football or player card Smith.
- Drag to reorder. Duplicate. Delete with undo.
- Each item shows a thumbnail rendered from live data and a status: ready, warning for missing optional data, blocked for missing required data, and whether its assets are cached for offline use.
- The show template in config/show-template.json seeds each new episode with the standard segments, resolved for the current week.
- An edit panel for the selected item: pin or change the subject, edit manual text and the optional headline on full-screen items, hide optional pieces, pick a layout variant.
- A Publish button that writes the rundown as a numbered, locked version for the control room. The button shows the last published version and whether the rundown has changed since.

**Live screen**

- Left: the rundown. Center: Preview, the next item, and Program, what is on air, both rendered by the same template code as the output page.
- Status bar: output connected or not, which transport, current snapshot week, a clock.
- Load lists published versions and opens the newest one, and a new version offered mid-show is accepted only between takes. Data editing is disabled in Live mode except Quick fix, which edits typed text, a headline or one data field and stays local to this PC. Switching back to Rundown asks for confirmation if something is on air.

**Keys**

| Key | Action |
| --- | --- |
| Enter | Take the preview item to air. Preview advances to the next item. |
| Esc | Clear the layer of the last-taken item, with its exit animation |
| Shift + Esc | Panic clear: cut every layer off immediately |
| Up / Down | Move the preview selection |
| Digits then Enter | Jump preview to that rundown item number. A bare Enter with no digits typed is a normal take. |
| U | Update the on-air graphic in place after a data edit |
| B | Toggle the corner bug, independent of other layers |
| G | Toggle the title-safe guide in preview only |

Keys work only while the Live screen has focus. The focused window is always shown clearly, so a stray key in another app never fires a graphic.

**Layers.** The output has three independent layers: bug on top, lower for lower thirds, full for full-screen graphics. Taking a full-screen graphic clears the lower layer. Taking a lower third over a full-screen graphic leaves the full-screen graphic up. Esc always acts on the layer of the most recent take.

**Local state.** On first launch the producer picks a folder, ideally a program OneDrive or shared folder. The app keeps one state file there through the File System Access API and writes it on every change: overrides, rundowns, episode history and the cached snapshot id. The browser remembers the folder permission. If the folder is unavailable, the app falls back to IndexedDB and shows a banner. Export and Import still exist for moving to another PC or recovering from a wiped machine.

**Two rooms: Publish and Load.** The show can be built in one room and played out from another. The build room needs only a browser. The control room runs the Live screen. Both load the same snapshot from GitHub Pages, so only the rundown has to move.

1. **Publish.** In the build room the producer presses Publish. The app writes a numbered, locked episode file to the shared state folder. The file holds the rundown, its typed text and headlines, this week's overrides, any permanent overrides not yet committed to the repo, and a stamp of the snapshot week and season data version.
2. **Load.** In the control room the Live screen lists published versions. Load opens the newest one. If its snapshot week or season data version does not match what the control room has, Load warns and stops until the operator confirms.
3. **Republish.** If the producer publishes again during the show, the control room shows a new-version notice and changes nothing. The operator accepts it between takes. Accepting never touches a graphic that is on air.
4. **Quick fixes.** The operator or producer in the control room can fix typed text, a headline or a single data field on any item. A quick fix is saved locally in the control room, marked with a local badge, and survives until the next accepted version replaces it. Changing the graphic on air takes an explicit press of U. Bigger changes are made in the build room and published.
5. **Transport.** The episode file travels by shared folder or by the bridge over the room network. The app tries the shared folder first and falls back to the bridge. The program lead ruled out a USB stick (2026-12-07); Export and Import of the state file remains as a manual recovery, not a transport.

## Output and switcher integration

The preferred path sends true alpha to the switcher from one source, which removes the frame-sync problem of two browser windows. The fallback keeps the show on air if the program only has the control-room PC. Phase 0 spike 3 and the switcher's inputs decide which applies.

| Setup | Hardware | Switcher needs | How it works | Trade-off |
| --- | --- | --- | --- | --- |
| OBS with NDI, preferred | Program-owned graphics PC on the same network as the switcher | An NDI input that accepts alpha, such as a TriCaster or vMix | The output page runs as an OBS browser source with a transparent background. The DistroAV plugin sends it as NDI with alpha. | Cleanest. No capture hardware. Needs a wired network between the PC and the switcher. |
| OBS with DeckLink key and fill | Graphics PC plus a DeckLink card with two outputs, one-time cost under $500 | Two SDI or HDMI inputs and a linear keyer | OBS DeckLink output in external keyer mode sends fill and key on two outputs. | Clean. Needs the card and two switcher inputs. |
| Browser window with chroma key, fallback | Any PC with a spare HDMI output | Any chroma keyer | A full-screen Chrome window draws graphics on solid green. | No installed software. Soft edges and green in team colors key badly. Templates are designed chroma-safe so this works without a redesign. |

**Output page requirements**

- Fixed 1920 by 1080 stage at native pixels. The OBS canvas, the browser source and the switcher input all run at 1920 by 1080 at the switcher's frame rate, 59.94 or 60. In the fallback, the HDMI display runs at the same and operating-system scaling is 100 percent.
- Background mode set in the URL: transparent for OBS, green for the fallback. A key mode, white on black, exists for a luma keyer and is produced by a CSS filter on the stage root.
- Runs with no internet after the first visit. App, fonts, theme, snapshot and logos come from the service worker cache or from the local bridge.
- Animations are CSS transitions and keyframes, which run on the compositor. Smooth at 60 frames per second on modest hardware.
- Recovers from a reload: on load it asks the control app for the current program state and redraws it without animating.
- No visible errors on air. Errors go to a log the control app shows.
- A 4-hour run without memory growth, tested in QA.

**How the control app talks to the output**

The messaging package defines one protocol: take, clear, update, state request and state reply, each carrying a layer and a scheduled start time. It runs over two transports with the same code above them.

- **BroadcastChannel** when control and output are pages of the same site in the same browser. Used in the fallback and in development. No server.
- **WebSocket to a local bridge** when the output lives inside OBS on the graphics PC. The bridge is a single Node script the student lead starts from a desktop shortcut. It serves the app on localhost, relays messages, pulls the newest snapshot from Pages when online, and writes the state file to disk. The control app on the control-room PC connects to it over the room network. Nothing is installed on the control-room PC in either case.

The control app holds program state for each layer and re-sends it whenever an output connects or reloads.

## Tech stack and repo structure

One language, TypeScript, across the whole project, with HTML and CSS for anything visible. Few dependencies, nothing that costs money, and nothing a student who knows basic web development cannot read.

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript. Node 20 LTS or newer for jobs, bridge and builds | One language everywhere |
| Templates | HTML and CSS per template, with one TypeScript bind function that fills slots from the schema | Text layout, wrapping, fonts, SVG logos and compositor animation come from the browser. A design student can restyle a template. |
| Renderer | A small stage package: loads a template, applies a theme, runs entrance, exit and update transitions, manages three layers, provides fit-text, contrast picking and the title-safe overlay | The only engine code in the project, and it stays under a few hundred lines |
| Control app UI | Preact plus Vite | Small and readable. Only the control app uses a framework. |
| Messaging | One protocol, two transports: BroadcastChannel and WebSocket | Same code whether the output is in Chrome or in OBS |
| Local bridge | One Node script with the ws package, started from a shortcut on the graphics PC | Relays messages, serves the app offline, writes the state file |
| Storage | State file through the File System Access API or the bridge, IndexedDB as a cache | Survives a reimaged PC |
| Offline | Service worker | Caches app, fonts, theme, snapshot and logos |
| Hosting | GitHub Pages | Free. A private repo needs GitHub Education for the program or a paid plan. |
| Schema and validation | zod | One definition for types, validation and docs |
| Jobs | Node scripts, one adapter per source. Python only for rembg cutouts in season setup. | Run in GitHub Actions on schedule or by hand |
| Output host | OBS Studio with DistroAV for NDI, or DeckLink output | Free, widely known, true alpha |
| Tests | Vitest for units, Playwright for screenshots of every template and theme, run only in CI | Catches layout breaks before Friday. Pinned to one environment so font rendering matches. |
| Formatting | ESLint and Prettier, enforced in CI, plus a lint rule against hard-coded look in templates | Consistent code students can follow |
| Browser | Current Chrome or Edge on the control PC. OBS's embedded Chromium on the graphics PC. | BroadcastChannel, File System Access API, consistent rendering |

**Repo structure**

```
extra-point-graphics/
  AGENTS.md           instructions for the agent builder, from the appendix
  apps/
    control/          Preact control app: Review, Rundown, Live, state
    output/           output page: transparent, green and key modes
    bridge/           local Node relay for the graphics PC
    sw/               service worker
  packages/
    schema/           zod schemas, types, migrations, resolvers
    templates/        one folder per template: manifest.json, template.html, template.css, bind.ts
    stage/            layers, theme loading, transitions, fit-text, contrast, safe-area overlay
    messaging/        protocol plus BroadcastChannel and WebSocket transports
  jobs/
    adapters/         espn/, ncaa/, statsncaa/, wku/, conference/, manualcsv/
    season/           crosswalk, rosters, logos, headshots, season report
    weekly/           results, standings, stats, merge, validate, report.json
    assets/           download, cutout, crop, WebP
    run-season.ts     npm run season -- --sport mbb --season 2026-27
    run-weekly.ts     npm run weekly
  config/
    scope.json        home team, sports, conferences, game counts, stat categories
    teams.json        team crosswalk, hand-verified
    stats/            per-sport stat definitions and labels
    colors.json       hand-kept team color fixes
    overrides.json    permanent overrides committed by the student lead
    show-template.json  the standard rundown each episode starts from
  themes/
    studio-gray/
    extra-point/
  fixtures/           recorded source responses and edge-case snapshots
  docs/               operator guide, Friday checklist, season checklist, troubleshooting, developer guide, spikes/
  .github/workflows/  season.yml, weekly.yml, ci.yml
```

**Conventions**

- The main branch holds code. Snapshots, season data and assets go to a data branch so the code history stays small. Assets are WebP at 400 px for headshots and SVG or PNG for logos.
- Secrets such as the SMTP login for the summary email live in GitHub Actions secrets, never in the repo.
- Every template, adapter and theme has a short README explaining what it does and how to change it.

## Build phases and timeline

Eight phases, ordered so the riskiest assumptions are tested first and real data is on a real screen in week one. Phase 0 is human work. Phases 1 to 5 are agent work, cut into tasks the builder can review in one evening, each ending with acceptance criteria that must pass before the next starts. Phases 6 and 7 happen at WKU. Dates are targets, not promises.

*Diagram: build timeline, 8 phases, 3 launch gates. Not exported, and older than the dates in the phase list below.*

Nothing is built between late April and mid-August. The summer gap is deliberate: the crew is away, and the system runs unattended on baseball and softball until the season ends.

**Phase 0: Discovery and spikes. December 2026.** See the Phase 0 section. Done when every question is answered, the output path is chosen, the template list is confirmed, and the repo exists.

**Phase 1: Walking skeleton on real data. December to mid-January.**

- Monorepo per the tech stack, with lint, format and CI on every push.
- packages/schema with all entities, the snapshot shape, resolvers and the overrides format.
- The ESPN adapter for men's basketball only: teams, schedule, scoreboard, records. The weekly job runs it on schedule and publishes a real snapshot to Pages.
- Season setup for men's basketball only: crosswalk for C-USA, rosters, logos, colors. Headshots can wait for Phase 2.
- Stage package: three layers, theme loading, transitions, fit-text, contrast, safe-area overlay. Transparent, green and key modes.
- Messaging with both transports and the local bridge.
- Studio Gray theme. Templates 2 and 4, lower third name and final score.
- A minimal control page: pick a game, take, clear, update.
- Done when a real WKU men's basketball final score, pulled by the scheduled job, is taken to air through the chosen output path on a real switcher or an OBS checkerboard preview, an output reload recovers program state, the app works with the network unplugged, and all tests pass.

**Phase 2: Data pipeline. January to February.**

- Adapters in this order: ESPN for all sports in scope, NCAA through ncaa-api for standings, leaders and stats, WKU Athletics for roster and headshots, manual CSV, conference site, and stats.ncaa.org last and only for baseball in V1.
- Season setup complete: headshots, cutouts, crops, gap report, crosswalk confirmation.
- Weekly pull complete: merge, validation rules, report.json, summary email, headshot gap check.
- Each adapter has unit tests against recorded responses in fixtures, never the live site.
- Done when one real weekly run produces a valid snapshot for every sport in season covering WKU, every conference team and every non-conference opponent, with full season stats for basketball and the baseball preseason roster loaded by season setup. A second run the same day makes no repeat downloads.

**Phase 3: Template library. February.**

- The remaining 9 templates, each with a manifest, fallbacks and an update-in-place transition.
- Playwright screenshot tests for every template across full data, missing data and longest names, in Studio Gray.
- Done when every template renders from the real snapshot and from the edge-case fixtures with no overflow, no clipped text and no unreadable color pairs, and screenshot tests pass.

**Phase 4: Control room app. February to March.**

- Review screen with overrides, crosswalk confirmation, photo upload, Refresh data, permanent override export.
- Rundown screen with picker, resolvers, reorder, thumbnails, statuses, asset cache status, show template.
- Live screen with preview and program, layers, keys and focus safety. State file through the File System Access API and the bridge.
- Publish and Load with version stamp checks, the new-version notice, Quick fix with the local badge, and all three transports.
- Done when a person who has not seen the app builds a 10-item rundown from the real snapshot, fixes two seeded data errors, publishes it from one PC, loads it on a second PC, runs it to the output using only the keys, and makes one quick fix, without help. Panic clear works from any state.

**Soft launch: basketball, February 2027.** The crew uses the system for men's and women's basketball segments in Studio Gray while Phase 4 finishes. Baseball and softball join in March when their seasons start.

**Phase 5: The Extra Point theme. March to April.**

- Inputs: the show's current logo, colors and a few frames of the current on-air look.
- Build themes/extra-point including motion and any animated open. Add it to every screenshot test.
- Done when every template looks finished in the new theme, switching takes one setting, and no template code changed to support it.

**Phase 6: Full integration and rehearsal at WKU. January 2027.** Moved up from August 2027.

- Season setup run for one sport by the student lead, with the builder watching. Football, volleyball and soccer are theirs to run in August.
- Graphics PC installed in the control room on the chosen output path. Control app bookmarked on the control PC.
- Two full dry runs with the student crew on real Friday data. Fix everything on the rehearsal list.
- Done when two dry runs and one real basketball episode air with no graphics failure caused by the system.

**Phase 7: Handoff. Late January to February 2027.** Moved up from September to October 2027.

- Deliver docs and training. Transfer any remaining access to the advisor.
- Run the system for 4 weeks with the builder on call, then step back.
- Done when the student lead runs a full Friday, including a data fix, with no help from the builder.

## Testing and QA

Testing aims at the failures that hurt a live show: a graphic that breaks on a real name, a feed that changed shape overnight, an output page that freezes mid-show. Tests never call live data sources.

**Automated, every push, in CI**

- **Schema tests.** Every fixture snapshot and every adapter's output passes zod validation.
- **Adapter tests.** Each adapter runs against recorded responses in fixtures. When a source changes shape, record a new fixture, update the adapter, and keep the old fixture as a regression test.
- **Merge and resolver tests.** Priority rules pick the right source, overrides always win, and each resolver picks the right game or table from a fixture week.
- **Template screenshots.** Playwright renders every template across every theme and fixture, with and without a headline for full-screen templates, and compares against approved images with a small pixel threshold. Approved images are recorded in CI, never on a laptop, so font rendering matches. A changed image fails the build until a person approves it.
- **Theme lint.** A template with a hard-coded color, font or duration fails the build.
- **Edge-case fixtures, at minimum:** longest school name in the conference, longest player name on the roster, a 24-character made-up name, a two-line headline; three-digit basketball scores, a 0-0 soccer draw, extra innings, overtime; postponed, canceled and in-progress games; a player with no headshot, a team with no SVG logo, a team whose colors match the panel; a standings table of 14 teams with ties; a week with no WKU game.

**Weekly, automatic, after each Friday pull**

- The validation report is the test. Errors in required fields reach the producer through the summary email.
- A smoke render: the job renders each template from the new snapshot and attaches the images to the run, so problems are visible before anyone opens the app.

**Before each launch, manual**

- **Soak test.** Output page runs 4 hours with a graphic taken every 30 seconds. Memory stays flat and frames do not drop.
- **Failure drills.** Unplug the network mid-show. Reload the output page. Close and reopen the control app. Restart the bridge. Reimage the browser and recover from the state file. Run with last week's snapshot. Publish a new version mid-show and confirm it never touches the on-air graphic. Lose the shared folder and load from the bridge, or from an Export of the state file. The show must continue in every case.
- **New-operator test.** A student who has never used the system runs a rundown after the 30-minute training.
- **Hardware check.** Run on the actual control-room PC and graphics PC, not the builder's laptop.

## Handoff, documentation and training

The system is only a gift if it keeps working after the builder steps away. Documentation and training are deliverables with the same weight as code.

**Documents in docs/, in plain language**

| Document | Reader | Length | Contents |
| --- | --- | --- | --- |
| Operator guide | Operator | 1 page | Start the system, the Live screen, every key, what to do if a graphic is wrong on air |
| Friday checklist | Graphics producer | 1 page | Open the app, read the report, fix flags, build the rundown, rehearse |
| Season checklist | Student lead | 1 page | When each sport's roster posts, run Season setup, confirm crosswalk matches, review the gap report |
| Troubleshooting | Producer, student lead | 2 to 3 pages | The pull failed, a source changed, the output is blank, the bridge is down, a logo is wrong, a headshot is missing. Each with the fix. |
| Developer guide | Student lead, future builders | As needed | How the pieces fit, how to add a template, an adapter or a theme, how to run tests, how to work on it with an AI coding agent |
| Admin guide | Faculty advisor | 1 page | Accounts and who owns them, the yearly handoff, how to give a new student access, the yearly dependency update day |

**Training**

- A 30-minute live session for the crew before the soft launch and again in Phase 6, recorded.
- A 10-minute screen-recorded walkthrough of the Friday workflow, linked from the README.
- A 30-minute developer session with the student lead on running Season setup, adding a template and fixing a broken adapter.

**Ownership**

- The GitHub organization, repo, Actions and the notification mailbox belong to the program. The faculty advisor and one department or IT role account are owners. The student lead is a maintainer.
- The graphics PC, OBS configuration and bridge shortcut belong to the program and are documented in the admin guide.
- No part of the system depends on the builder's personal accounts, keys or machine.
- Each spring, the outgoing student lead trains the incoming one using the developer guide, the Friday checklist and the season checklist, and the advisor updates access.
- Once a year, the student lead updates dependencies and reruns the full test suite on a quiet week.
- The builder stays available for questions for the first 4 weeks after full launch, then on an informal basis.

## Risks and mitigations

The two biggest risks are unofficial data sources changing and the system outliving its builder. Both are handled by design: adapters plus overrides for the first, ownership and docs for the second.

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| An unofficial source changes shape or blocks requests | High over a season | One week's data missing for that source | Spike 1 before any code. One adapter per source, recorded-fixture tests, validation report, last week's snapshot as fallback, manual override on every field. |
| A source blocks GitHub Actions runner IPs specifically | Medium | That adapter never works from the job | Found in spike 1. Options: a different endpoint, slower rate, the student lead running that adapter locally and committing its output, or manual CSV. |
| Thin data for softball, volleyball and soccer | High | Fewer stats on those graphics | Stats for those sports deferred to V1.5. Templates drop missing stats and fall back to scores and records. |
| Student turnover leaves nobody who understands the system | High within 2 years | System abandoned | Program-owned accounts, plain HTML and CSS, developer guide, yearly handoff ritual, named student lead, season checklist tied to the calendar. |
| The program cannot provide a graphics PC | Medium | Softer-looking graphics | Fallback output path with chroma key. Templates are chroma-safe from the start. |
| Control-room PC wipes browser storage | Medium | Overrides and rundowns lost | State file in a program folder, written on every change. Permanent overrides and the show template live in the repo. |
| Wrong team crosswalk shows the wrong logo or record on air | Medium | Visible error | Crosswalk is hand-verified. New matches require confirmation in Review. Preview thumbnails and the weekly smoke render. |
| Copyright claim on a YouTube upload over a scraped logo or headshot | Low | One video flagged | Templates work without opponent headshots. Remove any asset on request. Move to official WKU files when possible. |
| Scraped headshots are publicly reachable on the Pages site | Medium | Wider exposure of copyrighted photos | Private repo with Pages through GitHub Education, or Cloudflare Pages from a private repo. |
| Scope creep | Medium | V1 never ships | Non-goals list. New ideas go to a V1.5 backlog. The launch order gates what is built when. |
| Builder time on personal hours | Medium | Slow progress | Agent does the build. Tasks sized for one evening of review. Soft launch with two sports keeps value flowing early. |
| Layout breaks on a real name or score on air | Medium | Visible error | Fit-text, edge-case fixtures, preview thumbnails, weekly smoke render. |
| OBS or the bridge is not running at show time | Medium | No output | Both start from one desktop shortcut. The control app's status bar shows output disconnected in red. Operator guide step one is check the status bar. |

## Appendix: text for AGENTS.md

This section is copied verbatim into AGENTS.md at the repo root in Phase 1. The plan document is for people. This file is for the agent.

```markdown
# Instructions for the agent builder

You are building the system described in docs/plan.md. Read the whole plan before
writing code, then work one phase at a time. A phase is finished only when its
"Done when" criteria pass. Stop and report at the end of each phase.

## How to work

1. Start each phase by writing a short plan in docs/plans/phase-N.md: tasks in
   order, files you will create, open questions. Each task should be reviewable
   in one evening. Wait for approval if anything departs from the plan.
2. Build in small, tested steps. Commit after each working step with a clear message.
3. End each phase with a report: what was built, how each acceptance criterion was
   verified, known gaps, and screenshots of any graphics.
4. Keep CHANGELOG.md and docs/ current as you go, not at the end.

## Rules

- No live data in tests. Tests use recorded fixtures only. Record new fixtures
  with a separate script.
- Be a polite client. At most 2 requests per second per host, an identifying
  User-Agent with a contact address, HTTP caching, retries with backoff. Never
  hammer a source to make a test pass.
- No paid services and no API keys unless the plan is updated to allow one.
- Few dependencies. Prefer the platform and the stack in the plan. Ask before
  adding any dependency not listed, and say why.
- Readable over clever. Students will maintain this. Short functions,
  descriptive names, comments that explain why, not what.
- Schema first. Never let a template read raw source data. If a template needs a
  field the schema lacks, propose a schema change first.
- Templates are HTML and CSS. No canvas, no animation library. Colors, fonts,
  shapes and motion come from theme tokens. Team colors come from data. The
  theme lint rule must pass.
- Fallbacks are required. Every template must render sensibly with each
  optional field missing.
- Templates are chroma-safe. No pure green and no large soft shadows.
- No secrets in the repo. Use GitHub Actions secrets.
- No AI at show time. Nothing in the running system calls an AI model.
- Do not guess facts about WKU. Conferences, schedules, colors, names and ids
  come from data or config/. If something is unknown, leave a clearly marked
  TODO and list it in the phase report.

## Ask before you

- Change the schema in a way that breaks existing snapshots or season data.
- Add a server beyond the local bridge, a cloud service beyond GitHub Pages and
  Actions, anything installed on the control-room PC, or a data source not in
  the plan's Sources table.
- Change the key map.
- Drop or merge a V1 template.

## Definition of done for any task

- Code passes lint, type checks and all tests in CI.
- New behavior has tests: unit for logic, screenshot for anything visible.
- The relevant README or doc is updated.
- It builds, deploys to GitHub Pages and runs in Chrome and Edge from a clean
  checkout with npm install and npm start.

## First task

Start Phase 1. Before writing code, confirm that docs/spikes/ contains results
for all four Phase 0 spikes and that decisions 6 and 7 in the plan are
confirmed. List any defaults you are building on.
```
