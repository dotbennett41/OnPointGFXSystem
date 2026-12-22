# The Extra Point

The show's own look: the Reading Pane design approved in the Phase 5 mockups. Tall panes in each
team's color with the school's logo as a faint watermark, a title block that draws its rule, flat
colors, square-ish corners (6px) and the **Tech wipe** motion package. It runs the same templates as
Studio Gray. The only difference is this folder.

## Motion rules

`theme.json` carries one back-to-back rule: a **matchup preview** followed by a **head to head** closes
the first to the middle (`out-close`) and then opens the second from the middle (`in-open`). Everything
else uses Tech wipe's own defaults. Add `motion.templates` and `motion.pairs` entries to change a template
or a pair (see packages/stage/README.md). The operator can still choose a way in and out for one item
with the Motion chip.

## Switching to it

It is the default: with no `theme` setting on the output address or the control page, this is the look.
For the plain look, put `theme=studio-gray` on both. See docs/running-the-graphics.md.

## Files

| File                   | Does                                                                                           |
| ---------------------- | ---------------------------------------------------------------------------------------------- |
| `theme.css`            | Every token and the `@font-face` rules                                                         |
| `theme.json`           | Title-safe margin, where the bug and lower third sit, and `"motion": {"package": "tech-wipe"}` |
| `fonts/`               | Barlow and Barlow Condensed (SIL Open Font License), served from the repo                      |
| `assets/show-logo.svg` | The show's logo for the corner bug. **A placeholder**, see below                               |
| `backgrounds/`         | Full-screen backgrounds by sport. `basketball.svg` is a placeholder court                      |

## What differs from Studio Gray

| Setting          | Studio Gray     | The Extra Point                                 |
| ---------------- | --------------- | ----------------------------------------------- |
| Corners          | `--radius` 10px | `--radius` 6px, `--radius-small` 4px            |
| Show tag         | none            | `--show-tag: 'The Extra Point'` in title blocks |
| Corner bug strip | the panel color | `--show-color`                                  |
| Motion           | Clean           | Tech wipe                                       |
| Behind a photo   | medium tile     | big logo, one-color silhouette                  |
| Timing           | stage defaults  | `--dur` 700ms, `--stagger` 90ms, `--gap` 20px   |

Colors and type are the ones in the mockups, which are Studio Gray's.

## Placeholders until the show's brand arrives

These are marked in `theme.css` and are the only things to change:

- **The court:** `backgrounds/basketball.svg` is a drawn stand-in for the men's and women's basketball background.
- **The logo:** `assets/show-logo.svg` is the same stand-in goalposts and ball as Studio Gray's.
- **`--show-color`:** a dark gray stand-in for the show's brand color, used by the corner bug's label strip.
- **Brand colors:** `--accent` and `--highlight` (the title rule and the winner bar) are Studio Gray's.

## Behind a player's photo

Two looks are built, and a theme shows one: the **big logo** (Extra Point) and the **medium tile** (Studio
Gray). In `theme.css`:

```css
--photo-logo-size: 130%; /* of the card's width; the card crops it */
--photo-logo-x: 50%; /* where its center sits */
--photo-logo-y: 37%;
--photo-logo-opacity: 0.14;
--photo-logo-filter: brightness(0) invert(1); /* a white silhouette. `none` keeps the logo's own colors */
--photo-tile-opacity: 0; /* the tile is off here */
```

For the tile instead, set `--photo-logo-opacity: 0` and `--photo-tile-opacity: 0.13`. For the big logo in the
school's own colors, set the filter to `none` and the opacity to about 0.34. A school with no logo file falls
back to its abbreviation, and the tile draws nothing.

## Backgrounds

Full-screen graphics sit on a background chosen by sport. `theme.css` says which sports have a picture:

```css
.xp-back-sheet[data-bg='mbb'],
.xp-back-sheet[data-bg='wbb'] {
  background-image: url('backgrounds/basketball.svg');
}
```

A sport with no rule sits on the flat `--backdrop` color. `--back-scrim` (0.6) darkens the picture so text
reads on it; raise it for a busier picture. The art lives in `backgrounds/`. **`basketball.svg` is a
placeholder court drawn from scratch** (NCAA lines on a wood tone, no stock art). Replace the file with the
show's own art, at least 1920x1080, and change nothing else. Add another sport the same way: one rule and
one file.

## Changing the motion

Change `"package"` in `theme.json` to `clean`, `broadcast`, `punchy` or `tech-wipe`, or define your own
package from the presets in packages/stage/README.md. Nothing in a template changes.

## Rules

Same as Studio Gray: no green, no soft shadows, text at 4.5 to 1 on its panel, fonts served locally.
`packages/stage/src/themes.test.ts` checks every folder in `themes/` against them.
