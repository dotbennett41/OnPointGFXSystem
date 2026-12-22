# @extra-point/stage

The small engine under every template. It owns the 1920 by 1080 surface, three layers, motion,
fitting text and color checks. It knows nothing about sports, data or the show's look.

## What is here

| File          | Does                                                                                                                                      |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `stage.ts`    | `createStage(host)`: three layers (`bug`, `lower`, `full`), `take`, `update`, `clear`, `panic`, `state`, output modes, title-safe guide   |
| `stage.css`   | The stage's own CSS: size, layer order, modes, the default enter, exit and update transitions                                             |
| `fit-text.ts` | `fitText(el, candidates, {minPx, maxPx})`: shrink, then fall back to a shorter form, never overflow                                       |
| `contrast.ts` | `pickTextColor` (light or dark text, 4.5 to 1) and `pickTeamColor` (swap to the secondary when the primary blends into the panel)         |
| `theme.ts`    | `loadTheme`, `teamVars` (turns team colors into `--home-color` and `--home-on-color`), `ThemeConfig`                                      |
| `motion.ts`   | The 52 preset names, the four starter packages, `resolveMotion`, and the helpers that number, measure and split a graphic before it plays |
| `motion.css`  | The presets themselves: plain CSS (transform, opacity and clip-path only), every timing a theme token                                     |

## Rules the stage keeps

- **Layers.** Taking a full-screen graphic clears the lower layer. Taking a lower third leaves a full-screen graphic up. The bug is independent.
- **Motion is CSS.** The code only adds classes: `xp-enter` then `xp-in` to enter, `xp-out` to exit, `xp-update` for an update in place. A theme with no `motion` setting uses the plain fade, whose durations come from `--enter-ms`, `--exit-ms` and `--update-ms`. A theme with one uses the presets below.
- **Reload.** `take(layer, graphic, { animate: false })` shows a graphic with no entrance, which is how the output page redraws after a reload.
- **Never visible errors.** Problems go to `onLog`, never to the screen. A failed update leaves the old graphic untouched.
- **Output modes.** `transparent` for OBS. `green` fills with chroma green for the HDMI fallback. `key` makes every graphic pixel white on black for a luma keyer.
- **Title safe.** `setSafeMargin(0.05)` sets `--safe-x` and `--safe-y` (96 and 54 pixels) for templates to use. `setSafeGuide(true)` draws the outline. Previews only.

## The background

Under the three layers sits a background that belongs to none of them. A full-screen graphic names the
one it wants with `data-bg` on its root (the templates set it to the item's sport id, or leave it off for
the flat theme color). The stage brings the background up with the first full-screen graphic, keeps it
while graphics change (so two basketball graphics back to back never flash the court), dissolves into
another when the next graphic wants a different one, and fades it out after the last full-screen
graphic has left. Panic and a reload redraw cut it with no fade. Lower thirds and the bug get none: they
float over the video.

The stage knows nothing about pictures. The theme maps names to images (see themes/extra-point) and sets
`--back-scrim` (how much the picture is darkened so text reads, 0 to 1) and `--back-ms` (the fade).

## Motion presets

A theme chooses how graphics move by name, in `theme.json`:

```json
{ "motion": { "package": "tech-wipe" } }
```

The built-in packages are `clean`, `broadcast`, `punchy` and `tech-wipe`. A package names the presets
for each layer (`full`, `lower`, `bug`): the enter presets, the exit presets and the transition used
when one graphic is taken over another. A theme can define its own package in `motion.packages` from
any of the 52 presets (the list is `MOTION_PRESETS` in `motion.ts`). A name that does not exist is
logged and skipped, and a missing package falls back to the plain fade, so a typo never stops air.

Templates carry no durations and no keyframes. They tag their parts with `data-p`
(`pane`, `head`, `title`, `sub`, `tag`, `rule`, `wm`, `win`, `score`, `tab`, `pill`, `row`, `text`, and
the lower third and bug parts, listed at the top of `motion.css`). Before a graphic plays, the stage:

- numbers the panes (`--i`, `--n`, `data-first`, `data-last`) and measures each to the screen edges
  (`--off-l`, `--off-r`, `--off-u`, `--off-d`) using layout offsets, so it is right in a scaled preview;
- splits titles and full-screen text into words or lines where a preset needs them.

A package can set the timing tokens `--dur`, `--stagger`, `--gap`, `--ease` and `--wm-opacity`; the theme's
`theme.css` supplies them otherwise. An exit never waits forever: it has a hard time limit, and **Panic**
cuts everything at once, in the middle of any move.

### Rules for one template, one pair, one item

A package is the default. Three things can change it, and the stage applies them in this order, each
over the one before: the package, the template's rule, the pair's rule, then the operator's choice on
the item.

```json
{
  "motion": {
    "package": "tech-wipe",
    "templates": { "final-score": { "enter": ["in-slide-up"], "exit": ["out-fade"] } },
    "pairs": [
      {
        "from": "matchup-preview",
        "to": "head-to-head",
        "exit": ["out-close"],
        "enter": ["in-open"]
      }
    ]
  }
}
```

- **`templates`** is keyed by template id. An `in-*` preset in `enter` replaces the package's `in-*`
  presets and keeps its parts (`p-*`); `p-*` presets in `enter` are added. `exit` replaces the package's exit.
- **`pairs`** match a graphic taken straight after another on the same layer, by template id (`*` matches
  any), first match wins. With `exit` or `enter` the first graphic leaves completely (so the screen is
  briefly clear of it) and only then the second arrives. With just `transition` the two are handed to that
  transition preset. A pair no rule names keeps the package's transition (the push).
- **The item's choice** is `graphic.motion = { enter, exit }`: one preset name each. The lists the operator
  sees come from `choicesFor(layer)` in `motion.ts`: `in-*` and `out-*` for full screen, `lt-*` for lower thirds. It comes from the Motion chip on
  the Rundown screen and rides on the take message, so an output that reloads gets it back. Asking for
  a way in, or out, also makes the first graphic leave before the second arrives. A name that is not an
  entrance or exit is logged and ignored.

`motionFor` and `handoff` in `motion.ts` hold these rules. The stage plays what they return and the control
app's Motion chip describes it, so the words and the motion cannot disagree. Change the rules there only.

The stage knows a graphic's template from `Graphic.template`, which the output page passes. Panic, a clear,
or a newer take while the first graphic is still leaving cancels the arrival of the second.

Taking a full-screen graphic over another plays the package's transition with both on screen. The push
moves keep the title block still when both graphics put it in the same place, and roll the title text
from one to the next.

## Reading the tests

`stage.test.ts` and `motion.test.ts` run in happy-dom, which has no layout and does not inherit custom properties, so those tests set values on the element. `themes.test.ts` checks that every folder in `themes/` is a drop-in replacement for the others. Real layout, fonts and motion are checked in a real browser: every template in every package settles, exits and survives Panic, and one graphic is taken over another in every package (`packages/templates/e2e/motion.spec.ts`).

## Changing it

Keep it small. If a change needs a framework, an animation library or canvas, it belongs somewhere else.
