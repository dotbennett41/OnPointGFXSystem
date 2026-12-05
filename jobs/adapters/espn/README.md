# ESPN adapter

Reads ESPN's undocumented site API and maps it to the schema in `packages/schema`. Built for men's basketball. Other sports are new entries in `endpoints.ts` plus their own ESPN team ids.

## What it does

- `collect()` is the entry point. It reads each team's page (record and conference), the home team's full schedule, and the conference scoreboard one day at a time. It returns games, records, the teams it could not map, and warnings.
- A failure on one team or one day becomes a warning and the rest continues. A failure on the home team's schedule is thrown, so the job can mark the source down.
- Every response is checked against `types.ts` before use. If ESPN changes shape, the error names the endpoint instead of producing wrong graphics.

## Things to know

- **Team ids differ per sport.** 98 is WKU in basketball but a different school in baseball. Crosswalk entries are keyed by sport.
- **Teams not in the crosswalk are reported, never guessed.** Their games are left out.
- **Conference games.** The schedule has no flag, so it is derived from each team's conference group. The scoreboard has a flag and wins when both exist.
- **Records.** ESPN's team page has overall record and streak only. Conference, home and away splits stay null until the NCAA standings fill them.
- **Game ids** use the Eastern date. A game moved to another day gets a new id.
- ESPN answers 400 to a date range with a conference group, so the scoreboard is read one day per request.

## Changing it

- When ESPN changes, record fresh responses with `node jobs/adapters/espn/record.ts` (add `NODE_USE_ENV_PROXY=1` behind a proxy), fix the mapper, and keep the old files as regression tests.
- Tests use only `fixtures/espn/`. They never call the live site.
