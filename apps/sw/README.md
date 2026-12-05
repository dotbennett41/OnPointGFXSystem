# Service worker

Makes both pages open with no internet after one visit.

- `src/worker.ts`: the logic, with the browser's `caches` and `fetch` passed in, so it is tested
  in Node (`worker.test.ts`).
- `src/sw.ts`: wires it to the real events. Built to `dist/site/sw.js` by `scripts/build-site.ts`,
  which fills in the list of files and a version that changes with every build.

| What                                 | How it is served                                                    |
| ------------------------------------ | ------------------------------------------------------------------- |
| Pages, scripts, styles, theme, fonts | Cached at install, served cache-first. A new build gets a new cache |
| `data/*.json`                        | Network first with a 4 second limit, then the last copy             |
| Logos                                | From the cache, refreshed in the background                         |
| `/bridge`, `/health`, other sites    | Never touched                                                       |

A new version waits until every open page is closed (no `skipWaiting`), so an output page that is
on air is never swapped under you. The first visit is claimed at once, so it works offline without
a second load. The control app asks the worker to keep the data files it read (`warm`); only
`data/` is accepted.

It needs a secure context: `localhost` or `https`.
