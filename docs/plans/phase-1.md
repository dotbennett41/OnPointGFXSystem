# Phase 1 plan: walking skeleton on real data

Goal: a real WKU men's basketball final score, pulled by the scheduled job, taken to air through the output path. Each task below is sized for one evening of review and ends in a commit.

## Starting state

- Spikes 1 and 2 are done. See docs/spikes/spike-1-2-sources.md. ESPN answers for men's basketball: team id 98, roster with headshots, 32-game schedule.
- Spikes 3 and 4 need hardware. Decisions 6 (AI policy) and 7 (graphics PC) are unconfirmed.
- **Defaults I am building on.** AI-assisted development is allowed (decision 6). The output page is built for OBS with a transparent background, and the HDMI chroma fallback is built alongside it (decision 7). Both are cheap to build together and neither commits the program to hardware.

## Tasks, in order

1. **Tooling.** npm workspaces, strict TypeScript, ESLint, Prettier, Vitest, and ci.yml running lint, type check and tests on every push. Done when CI is green on an empty test.
2. **Schema.** packages/schema with zod entities, the snapshot shape, season data, subject resolvers and the overrides format. A hand-built fixture for WKU, three opponents and one men's basketball game, plus edge cases: long names, missing headshot, postponed game. Done when fixtures validate and a bad fixture fails.
3. **ESPN adapter, men's basketball.** Teams, schedule, scoreboard and records, tested against recorded responses in fixtures/. A separate record script, never run in tests. Polite client: 2 requests per second per host, identifying User-Agent, retries, HTTP cache.
4. **Weekly job and publish.** run-weekly.ts writes a validated snapshot and report.json. weekly.yml runs it on schedule and by hand, commits to the data branch and deploys Pages.
5. **Season setup, men's basketball.** Crosswalk for Conference USA keyed by team and sport, rosters, logos, colors. Unconfirmed matches go to the season report. Headshots wait for Phase 2.
6. **Stage package.** Three layers, theme loading from CSS custom properties, fit-text, contrast picking, entrance, exit and update transitions, title-safe overlay.
7. **Messaging and bridge.** One protocol with BroadcastChannel and WebSocket transports, and the local bridge. State re-sent on output reload.
8. **Studio Gray and two templates.** Theme, then templates 2 (lower third, name) and 4 (final score), each with a manifest, fallbacks and screenshot tests across full data, missing data and longest names.
9. **Control page, output page, service worker.** A minimal page to pick a game, take, clear and update. Output modes: transparent, green, key. Offline after one visit.
10. **Phase report.** Each acceptance criterion verified, known gaps, screenshots.

## Files created

packages/schema, packages/stage, packages/messaging, packages/templates, apps/bridge, apps/control, apps/output, apps/sw, jobs/adapters/espn, jobs/season, jobs/weekly, config/scope.json, config/teams.json, themes/studio-gray, fixtures/, and the three workflows.

## Open questions

- None block task 1 to 4. Task 9's done-when needs either a switcher or OBS over a checkerboard. I will verify with OBS-style transparent rendering in a headless browser and note that a physical switcher test remains.
- Which GitHub account owns Pages for the soft launch? The repo is personal for now and moves to the program's organization later.

## Departures from the plan

Phase 1 is built. See docs/phase-1-report.md for what changed against this plan, how each
"done when" criterion was verified, the gaps, and the questions that need a person.

The spike findings change Phase 2 (WKU Athletics, stats.ncaa.org and the conference standings page are blocked), not Phase 1.
