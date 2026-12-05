# @extra-point/stage

The small engine under every template. It owns the 1920 by 1080 surface, three layers, motion,
fitting text and color checks. It knows nothing about sports, data or the show's look.

## What is here

| File          | Does                                                                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `stage.ts`    | `createStage(host)`: three layers (`bug`, `lower`, `full`), `take`, `update`, `clear`, `panic`, `state`, output modes, title-safe guide |
| `stage.css`   | The stage's own CSS: size, layer order, modes, the default enter, exit and update transitions                                           |
| `fit-text.ts` | `fitText(el, candidates, {minPx, maxPx})`: shrink, then fall back to a shorter form, never overflow                                     |
| `contrast.ts` | `pickTextColor` (light or dark text, 4.5 to 1) and `pickTeamColor` (swap to the secondary when the primary blends into the panel)       |
| `theme.ts`    | `loadTheme`, `teamVars` (turns team colors into `--home-color` and `--home-on-color`), `ThemeConfig`                                    |

## Rules the stage keeps

- **Layers.** Taking a full-screen graphic clears the lower layer. Taking a lower third leaves a full-screen graphic up. The bug is independent.
- **Motion is CSS.** The code only adds classes: `xp-enter` then `xp-in` to enter, `xp-out` to exit, `xp-update` for an update in place. Durations come from `--enter-ms`, `--exit-ms` and `--update-ms`, so a theme changes motion without code. A template may restyle those classes for its own animation.
- **Reload.** `take(layer, graphic, { animate: false })` shows a graphic with no entrance, which is how the output page redraws after a reload.
- **Never visible errors.** Problems go to `onLog`, never to the screen. A failed update leaves the old graphic untouched.
- **Output modes.** `transparent` for OBS. `green` fills with chroma green for the HDMI fallback. `key` makes every graphic pixel white on black for a luma keyer.
- **Title safe.** `setSafeMargin(0.05)` sets `--safe-x` and `--safe-y` (96 and 54 pixels) for templates to use. `setSafeGuide(true)` draws the outline. Previews only.

## Reading the tests

`stage.test.ts` runs in happy-dom, which has no layout and does not inherit custom properties, so those tests set `--exit-ms` on the element. Real layout, fonts and transitions are checked in a real browser by the template screenshot tests (Phase 1 task 8).

## Changing it

Keep it small. If a change needs a framework, an animation library or canvas, it belongs somewhere else.
