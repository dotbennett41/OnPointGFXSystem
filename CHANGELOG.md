# Changelog

## Unreleased

- Added the build plan, agent instructions and empty repository structure.
- Phase 0 spikes 1 and 2 recorded in docs/spikes. Phase 1 plan added.
- Phase 1 task 1: monorepo tooling (TypeScript, ESLint, Prettier, Vitest, CI).
- Phase 1 task 2: schema package (zod entities, snapshot, season data, overrides, subject resolvers) with hand-built fixtures and tests.
- Phase 1 task 3: ESPN adapter for men's basketball (polite HTTP client, response checks, mapper, collector), recorded fixtures and tests.
- Phase 1 task 5: season setup for men's basketball (team id crosswalk, rosters, logos and colors, season report). Safe to rerun. Added `getBytes` to the HTTP client and the report, manifest and run-status schemas.
- Phase 1 task 4: weekly pull (snapshot, report, latest pointer, last-run status, standings from records, email summary). Added the weekly, season and Pages workflows, the data-branch and email scripts, and docs/runbook-data.md.
- ESPN adapter now reads conference, home and road splits, and counts out-of-scope scoreboard games instead of warning about them.
- Phase 1 task 6: stage package (three layers, enter, exit and update transitions, transparent, green and key modes, title-safe guide, fit-text with shorter-form fallback, contrast and team color picking, theme loading). Checked in real Chromium as well as unit tests.
- Phase 1 task 7: messaging package (one protocol, BroadcastChannel and WebSocket transports, shared program-state reducer, control and output links with sequence ordering, scheduled starts and state recovery) and the local bridge (relay, static server, saved program state, optional token and https).
- Phase 1 task 8: Studio Gray theme (tokens, local Barlow fonts), the templates package with the final score (template 4) and lower third name (template 2), the theme lint, edge-case fixtures, and layout checks in real Chromium (overflow, title-safe area, contrast, no chroma green) run in CI. Approved screenshots are recorded by a manual CI workflow, see docs/screenshots.md. Team colors with no data now log a clear message.
- Phase 1 task 9: the output page (stage, templates and messaging wired together, transparent, green and key modes, scaled to the window), the minimal control page (pick a game, take, update, clear, panic, key map, on-air list, preview, output addresses, log panel, banners for demo data and a failed pull), the service worker (offline after one visit), the site build and `npm start`. Added `log` and `status` to the messaging links and `connectFromParams`. Browser tests run the built site through the real bridge, including stopping the server and reloading offline. Pages now deploys the built site.
- Phase 1 task 10: phase report (docs/phase-1-report.md) with each acceptance criterion, known gaps and open questions, and an acceptance test that checks the phase's done-when against real data (`XP_ACCEPT=1 npx playwright test acceptance`). The site tests now always build with sample data. `scripts/build-site.ts` gained `--out` and `--demo`. First live run of Season setup and the weekly pull for men's basketball, from a cloud container: 0 errors.
