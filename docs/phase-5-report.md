# Phase 5 report: The Extra Point theme

Plan: docs/plans/phase-5.md (three departures approved 2026-12-09). Screenshots are in
docs/phase-5-screenshots.

## The short version

All twelve templates are in the Reading Pane look, there is a motion engine in the stage, and the look
is chosen by one setting.

- **The look.** Tall panes in each team's color with the school logo as a faint watermark, a title block
  with a drawn rule, rank tabs and stat pills, a bar across a winner's pane. Every template was built to
  match the approved mockups, group by group, with your sign-off after each group.
- **The motion.** The 52 approved presets are plain CSS in the stage. A theme picks a package by name
  (Clean, Broadcast, Punchy or Tech wipe) in `theme.json`. Templates contain no durations and no keyframes.
- **Two themes.** `themes/extra-point` (Tech wipe) and `themes/studio-gray` (updated to the same layout,
  Clean). Switching is `theme=extra-point` on the output address, and on the control page so its
  previews match.
- **Safe on air.** A typo in a theme's motion is logged and skipped. A graphic with nothing tagged still
  fades. Exits have a time limit, and Panic cuts everything instantly, mid-move.

## What you need to do next

1. **Look at the screenshots** in docs/phase-5-screenshots (each template in both themes, and six frames
   caught part way through Tech wipe moves).
2. **Re-run Season setup** for `mbb`, then `wbb` (WKU red, the corrected Conference USA colors and the
   conference headshots only reach the data that way).
3. **Send the show's logo and brand colors.** They go in `themes/extra-point/` only (see Known gaps).
4. **Try it on a real output.** Add `theme=extra-point` to the OBS browser source address.

## Done when, criterion by criterion

| Criterion (plan)                               | How it was checked                                                                                                                                                                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every template looks finished in the new theme | Your approval of each group against the mockups; all 12 cases drawn in both themes in Chromium (layout checks: no overflow, title-safe, 4.5:1 contrast, no green, no unexpected warnings); smoke render on the demo data                        |
| Switching takes one setting                    | `themes.test.ts` (every theme folder has the same tokens, valid json, local fonts); `theme-setting.test.ts` (the control page passes `?theme=` on); a site test opens the output with and without it and reads the theme, tag and corner radius |
| No template code changed to support a theme    | Departure 1 was the one-time restructure. The theme lint still passes for all 12 templates: no color, font or duration in a template stylesheet                                                                                                 |
| Motion never leaves a graphic stuck            | 48 browser tests: each of the 12 templates in each of the 4 packages comes in, settles with no part left offset or clipped, clears, and is cut by Panic 250 ms into a second entrance                                                           |
| Taking one graphic over another                | 4 browser tests (one per package): six pairs of different templates, each ending with only the new graphic and no leftover transition state; then Panic in the middle of a transition                                                           |
| The real output page                           | A site test with `theme=extra-point`: a take plays Tech wipe, a lower third rolls in over it, Panic leaves nothing, and Panic part way through an entrance means nothing appears late                                                           |

All checks pass: `npm run check` (1157 unit tests), the templates project (302), smoke and site (32, with 8 skipped that need real data).

## Decisions made on the way

- **Tech wipe is the default for The Extra Point.** The other three packages stay one setting away.
- **No score-update animation.** A changed number swaps with no animation. The standings rows trading
  places is the only update move kept.
- **Push left matches Push up** (title block stays, the old panes leave, the new ones arrive).
- **Per-layer picks** the review did not decide are set per package: Clean uses a rise lower third, the
  fade bug and a crossfade; Broadcast a wipe, the expanding bug and Push left; Punchy a slide, the
  corner bug and a wipe over; Tech wipe a stack, the expanding bug and Push up.

## Things found and fixed along the way

- **Control previews ignored the theme.** They always drew Studio Gray, whatever the output used, and the
  show logo path was fixed to Studio Gray's folder. Both now follow `?theme=`.
- **A long attribution overflowed beside the show tag** (Full-screen text, Extra Point only). It now
  wraps to two lines before shrinking.
- **The settle check's own false alarms.** A finished wipe leaves an all-zero clip, and the leaders'
  value pill centers itself with its own transform. The check allows both and still fails a part left
  offset or part-clipped.

## Known gaps

- **The two looks are close in a still.** The approved mockups used Studio Gray's colors and type, so the
  stills differ in the show tag, 6px against 10px corners, and the corner bug strip. The real difference
  is the motion. When the brand colors arrive, the stills will differ too.
- **The show's logo and brand colors are placeholders.** `themes/extra-point/assets/show-logo.svg` is
  the same stand-in as Studio Gray's, and `--show-color` is a dark gray. `--accent` and `--highlight`
  are Studio Gray's. All are marked in `theme.css`.
- **Test logos are stand-ins** (a circle, a triangle) in every screenshot. Real school logos load from the
  data on air.
- **The demo data's WKU color** is brighter red than `config/teams.json` (`b01e24`), and the text on it
  is chosen black by the contrast rule. With the real color it will be white.
- **`p-mark` (the show mark moving in) is not applied.** It was kept in review but needs the real logo.
- **Fourteen non-conference teams** still have black or missing colors. They matter when one is on air.
- **Headshots are 400x300** and soft at full screen on a large Player card. They hold at the sizes drawn.
- **Push up from a graphic with no title block** (such as a plain Final score) shows the rule before the
  title words. It is clean only when both graphics have a title.
- **A 12-inning line score** uses small rows (about 21px): legible but tight.
- **Baselines.** Approved screenshots (`XP_COMPARE`) are recorded in CI. Run **Approve screenshots** once
  after you are happy with the stills, so The Extra Point's images join the record.
