# Control app

The producer's page. Preact and Vite. Three screens: Review (fix data), Rundown (build the show)
and Live (run it from the keys). `?classic=1` opens the Phase 1 page on its own (pick a game,
take, update, clear, panic), a plain fallback.

| File                | Does                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------- |
| `src/main.tsx`      | Connects first, loads data, renders, registers the service worker                            |
| `src/data.ts`       | Reads `latest.json`, the snapshot, the season data and `last-run.json`                       |
| `src/games.ts`      | The game list: played newest first, upcoming soonest first                                   |
| `src/controller.ts` | The classic page's buttons and keys. No framework, so it is tested directly                  |
| `src/app.tsx`       | The classic page. Thin: it shows the controller's state                                      |
| `src/live/`         | The Live key map (`director.ts`) and quick fixes (`quickfix.ts`). No framework               |
| `src/state/`        | The local state file: schema, store, folder and browser backends                             |
| `src/rundown/`      | Rundown items, a kind per template, resolve (ready, warning, blocked), editor, show template |
| `src/publish/`      | Episode files (numbered, written once), transports, publish, "changed since"                 |
| `src/overrides/`    | Overrides applied to the data, checked before saving, exported; photo crop                   |
| `src/review/`       | Reports, crosswalk, search and field lists for the Review screen                             |
| `src/screens/`      | The shell (nav, state bar, panic), Review, Rundown, Live, thumbnails, the item editor        |

Design rules kept here:

- **Connect before loading data.** Clear and panic must work even if data cannot load.
- **Turn schema entities into template data here** (`finalScoreFromGame`), so the output page never
  needs the season file and a take is self-contained.
- **Refuse a bad take before sending it**, with a plain message, rather than leaving it to the output.
- **Never trust typing.** Keys that act on air ignore text boxes, except Shift+Esc.

See docs/running-the-graphics.md for how to run it.
