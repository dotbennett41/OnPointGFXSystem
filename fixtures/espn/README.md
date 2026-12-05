# ESPN fixtures

Raw responses recorded on 2026-12-05 by `jobs/adapters/espn/record.ts`. Tests read these files and never call the live site. When ESPN changes shape, record again, fix the adapter, and keep the old files as regression tests.

- `mbb-team-98.json`: WKU men's basketball team page, 6-3 with a one-game win streak.
- `mbb-team-242.json`, `mbb-team-2534.json`: Rice and Sam Houston team pages.
- `mbb-schedule-98.json`: WKU's 32-game schedule, 9 final and 23 scheduled.
- `mbb-scoreboard-20261204-g11.json`: the Conference USA scoreboard for one day, with line scores.
