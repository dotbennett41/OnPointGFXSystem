# The Extra Point

The show's own look: the Reading Pane design approved in the Phase 5 mockups. Tall panes in each
team's color with the school's logo as a faint watermark, a title block that draws its rule, flat
colors, square-ish corners (6px) and the **Tech wipe** motion package. It runs the same templates as
Studio Gray. The only difference is this folder.

## Switching to it

One setting: `theme=extra-point` on the output address (and on the control page, so its previews match).
See docs/running-the-graphics.md. Remove it to go back to Studio Gray.

## Files

| File                   | Does                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `theme.css`            | Every token and the `@font-face` rules                                                         |
| `theme.json`           | Title-safe margin, where the bug and lower third sit, and `"motion": {"package": "tech-wipe"}` |
| `fonts/`               | Barlow and Barlow Condensed (SIL Open Font License), served from the repo                      |
| `assets/show-logo.svg` | The show's logo for the corner bug. **A placeholder**, see below                               |

## What differs from Studio Gray

| Setting          | Studio Gray     | The Extra Point                                 |
| ---------------- | --------------- | ----------------------------------------------- |
| Corners          | `--radius` 10px | `--radius` 6px, `--radius-small` 4px            |
| Show tag         | none            | `--show-tag: 'The Extra Point'` in title blocks |
| Corner bug strip | the panel color | `--show-color`                                  |
| Motion           | Clean           | Tech wipe                                       |
| Timing           | stage defaults  | `--dur` 700ms, `--stagger` 90ms, `--gap` 20px   |

Colors and type are the ones in the mockups, which are Studio Gray's.

## Placeholders until the show's brand arrives

These are marked in `theme.css` and are the only things to change:

- **The logo:** `assets/show-logo.svg` is the same stand-in goalposts and ball as Studio Gray's.
- **`--show-color`:** a dark gray stand-in for the show's brand color, used by the corner bug's label strip.
- **Brand colors:** `--accent` and `--highlight` (the title rule and the winner bar) are Studio Gray's.

## Changing the motion

Change `"package"` in `theme.json` to `clean`, `broadcast`, `punchy` or `tech-wipe`, or define your own
package from the presets in packages/stage/README.md. Nothing in a template changes.

## Rules

Same as Studio Gray: no green, no soft shadows, text at 4.5 to 1 on its panel, fonts served locally.
`packages/stage/src/themes.test.ts` checks every folder in `themes/` against them.
