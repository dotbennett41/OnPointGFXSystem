# Studio Gray

The show's first look, deliberately plain: charcoal panels, a pale steel accent and condensed
bold type. It is a starting point to be replaced, not a brand. A new look is a new folder here
with the same files, and no template changes.

It is no longer the default: the show's own look, The Extra Point, is. Use this one with
`theme=studio-gray` on the output address and the control page.

## Files

| File         | Does                                                                                                 |
| ------------ | ---------------------------------------------------------------------------------------------------- |
| `theme.css`  | Every token (colors, fonts, shape, motion) and the `@font-face` rules                                |
| `theme.json` | Layout the CSS cannot hold: title-safe margin, where the bug and lower third sit, the motion package |
| `fonts/`     | Barlow and Barlow Condensed (SIL Open Font License, see `fonts/OFL.txt`), served from the repo       |

## Tokens a template may use

- **Surfaces:** `--panel`, `--panel-raised`, `--panel-line`, `--backdrop`, `--plate` (the light tile behind a logo), `--on-plate`, `--neutral` (used when a team has no usable color).
- **Text:** `--text-primary`, `--text-secondary`, `--text-muted`.
- **Emphasis:** `--accent`, `--highlight`, `--danger`.
- **Type:** `--font-display`, `--font-body`, `--font-numeral`, `--weight-display`, `--weight-body`, `--tracking-display`, `--tracking-label`.
- **Shape:** `--radius`, `--radius-small`, `--border-width`, `--rule-width`.
- **Watermark:** `--wm-opacity` (how strongly a school logo shows behind a pane's text; Studio Gray leaves the default 0.2).
- **Behind a player's photo:** two looks, and a theme shows one and sets the other's opacity to 0. Studio Gray shows the **medium tile** (`--photo-tile-opacity: 0.13`, big logo off with `--photo-logo-opacity: 0`). The tile is offset rows of the school logo as a one-color silhouette, turned a few degrees. `--photo-tile-filter` changes its color (`none` keeps the logo's own colors). Extra Point shows the big logo instead.
- **The show:** `--show-tag` (a quoted string for the small tag in title blocks; none here, so none is drawn) and `--show-color` (the corner bug's label strip; falls back to the panel).
- **Motion:** the `motion` package in `theme.json` picks the moves (Studio Gray uses Clean). Timing is `--dur`, `--stagger`, `--gap` and `--ease`; Studio Gray leaves them at the stage's defaults. `--enter-ms`, `--exit-ms`, `--update-ms`, `--stagger-ms` and `--enter-offset` drive the plain fade used by a theme with no package.

Team colors are not here. They come from data and arrive as `--home-color`, `--home-on-color`,
`--away-color` and `--away-on-color`.

## Rules for any theme

- **Chroma safe.** No pure green anywhere, and no large soft shadows. The preview tests fail a
  graphic that contains green.
- **Readable.** Text on a panel reaches 4.5 to 1.
- **Fonts are local.** They load from `fonts/`, never from a CDN, so the graphics PC works with
  no internet. `font-display: block` avoids a flash of the wrong face on air.

Changing a token changes every graphic. After changing one, run `npx playwright test` and look
at the screenshots (see docs/screenshots.md).
