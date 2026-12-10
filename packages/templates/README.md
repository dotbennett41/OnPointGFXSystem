# @extra-point/templates

The graphics. Each template is a folder:

```
final-score/
  manifest.json    id, number, layer, required and optional fields, editable text, fallbacks
  template.html    the static structure, with data-slot attributes where data goes
  template.css     layout only: every color, font and duration is a theme token
  index.ts         the zod schema for its data, and mount(data, ctx)
```

A template never reads raw source data or the season file. The control app turns schema entities
into the template's own data (`finalScoreFromGame` for the final score), so the output page can
draw it from a message alone.

## The contract

`mount(data, ctx)` returns `{ element, fit(), update(data) }`.

- `element` goes to the stage. `fit()` runs once it is on the page and fonts are loaded.
- `update(data)` redraws in place. The stage plays the update transition around it.
- `ctx.log(level, message)` is where problems go. Nothing is ever shown on screen as an error.
- `ctx.backdrop` and `ctx.panel` are the theme colors, so team colors can be checked against
  what they sit on.

## Fallbacks

Every optional field has a defined fallback, written in `manifest.json` and tested:

| Missing                                                             | Drawn instead                                             |
| ------------------------------------------------------------------- | --------------------------------------------------------- |
| headline                                                            | no band, the teams take the room                          |
| logo, or one that fails                                             | the abbreviation in the plate, and a line in the log      |
| record                                                              | nothing                                                   |
| team colors                                                         | a neutral block, and a line in the log                    |
| score (not played)                                                  | the status chip alone                                     |
| lower-third title                                                   | nothing, no empty bar                                     |
| standings: conference record, games back or points                  | the column is not drawn                                   |
| standings: more than 6 rows                                         | two panes, rows tighten from 7 a pane                     |
| around the conference: game not played                              | the status (date and time, or POSTPONED), no score        |
| around the conference: more than 4 games                            | two rows of shorter cards                                 |
| schedule: start time not set                                        | TBA                                                       |
| schedule: no game has a TV channel                                  | the TV column is not drawn                                |
| schedule: opponent record                                           | nothing                                                   |
| topic lower third, full-screen text: no team                        | a neutral color bar and no logo                           |
| corner bug: no logo, or one that fails                              | the show's name in text, and a line in the log            |
| corner bug: no label                                                | the bug closes up around the logo                         |
| full-screen text: no attribution                                    | the line under the text is not drawn                      |
| player card: no headshot                                            | team color, jersey number large over the logo             |
| player card: no stats (sat out, no line, no group)                  | one plain line says why, no empty tiles                   |
| player card: a stat the player does not have                        | skipped, the next key stat takes its place                |
| head to head: different positions                                   | only the stats both players have                          |
| head to head: no shared stats, no stats, or a season against a game | not built: the control app says why, it never goes to air |
| head to head: a tie, or a made-attempted stat                       | neither side is highlighted                               |

## Layout and motion

All twelve share the Reading Pane layout, built from the pieces in `src/shared`: a title block with a
rule (`xp-head`), tall panes in a team color with the school logo as a faint watermark (`xp-pane`,
`xp-wm`) and a bar across a winner's pane. A template marks its moving parts with `data-p` tags and
contains no durations or keyframes: the theme picks the motion by name (see packages/stage/README.md).
The small show tag in a title block is the theme's `--show-tag`, so no show name lives in a template.

## The background

A full-screen template draws no backdrop of its own. It tells the stage which background it wants by
setting `data-bg` to its data's optional `sport` (`setBackground` in `src/shared/parts.ts`), and the stage
draws it behind everything and keeps it between graphics. The control app adds the item's sport to every
full-screen graphic. A graphic with no sport sits on the theme's flat backdrop color.

## Rules

- HTML and CSS only. No canvas, no animation library.
- **The theme lint** (`lint.ts`, run in the unit tests) fails a template that hard-codes a color,
  a font or a duration, in its CSS or in an inline style. Local layout variables such as
  `--fs-score-size` are fine.
- Chroma safe: no pure green, no large soft shadows.
- Text gets shorter before it gets small: `fitText` tries the full name, then the short name, then
  the abbreviation, shrinking down to a minimum size. It never overflows.

## Adding a template

1. Add the folder above and register it in `src/index.ts`.
2. Add edge cases to `src/cases.ts`: the longest text, each optional field missing, an odd value.
3. Run `npx vitest run` and `npx playwright test`. Look at `test-results/shots/`.
4. Add the template to the table in docs/plan.md if it is not already there.

## Looking at a template

```bash
npx vite --config packages/templates/vite.config.ts
```

Then open `/packages/templates/preview/index.html?template=final-score&case=headline`. Other
parameters: `mode=green|key|transparent`, `guide=1` for the title-safe outline, `theme=extra-point`
for the other look and `motion=tech-wipe` (or clean, broadcast, punchy) to play that package.

## Tests

- `*.test.ts`: manifests, lint (with examples that must fail), schemas, fallbacks, data mapping.
- `e2e/`: every case in real Chromium. See docs/screenshots.md.
