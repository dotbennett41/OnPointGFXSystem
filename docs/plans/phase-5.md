# Phase 5 plan: the Extra Point theme

Plan source: Phase 5 in docs/plan.md. Phases 1 to 4.5 are done. This phase turns Studio Gray's plain look
into the show's own: the "Reading Pane" look and its motion. Both were designed and approved as mockups
before any code (the look in two rounds on the design canvas, the motion in five review rounds), so this
plan is about building exactly what was approved.

## What is approved

- **The look.** Tall panes in the team color with the school logo as a faded watermark, a narrow middle
  pane, a title block with a thin rule, rank tabs and stat pills. All 12 templates were drawn. Flat colors,
  hard edges, no soft shadows.
- **The motion.** 52 named presets, each reviewed live: entrances, exits, pane-by-pane moves, title and
  rule moves, score moves, lower thirds, corner bug, and push transitions between two graphics. Four
  starter packages: Clean, Broadcast, Punchy and Tech wipe (the producer's favorite).
- **Team colors.** WKU red and the four Conference USA corrections are in `config/teams.json`. Season setup
  must be re-run by the producer for them to reach the data.

## Three departures from the plan, for approval

1. **Templates change once.** The plan says "no template code changed to support" the theme. The Reading
   Pane look is a different layout (tall panes, a watermark layer, a title block, part tags), and layout
   lives in template HTML and CSS. So every template is restructured one time. After that, a theme changes
   only tokens: colors, fonts, shapes, watermark strength and motion by name. That keeps the plan's intent
   for every theme after this one.
2. **Studio Gray gets the same layout.** One layout, two looks. The alternative, keeping the old wide
   layout behind a theme switch, doubles every template's CSS for no gain. Studio Gray's screenshots all
   change; its colors stay plain.
3. **The stage gets a motion engine.** Today the stage only adds `xp-enter`, `xp-out` and `xp-update` and
   each template animates itself. The approved motion needs the stage to measure the panes, number them,
   wait for exits to finish and run a transition between two graphics. The templates keep only part tags
   (`data-p="pane"`, `title`, `rule`, `wm`, and so on). No template contains a duration.

## Design rules for the phase

- **Theme tokens only.** Colors, fonts, shapes and durations come from the theme. The theme lint rule must
  pass for every template. The motion presets live in the stage package and read tokens, so they are not
  template CSS.
- **No schema change.** The templates' data shapes and manifests do not change. Every fallback in each
  manifest still holds, and the edge-case fixtures (longest names, no logo, no headshot, 14-team table)
  still pass.
- **Measure in layout units.** The pane measuring uses offsets, not screen rectangles, so it is correct in
  the scaled preview boxes on the Live screen as well as on the output page.
- **Never block air.** A graphic with no panes or no motion setting still enters with a simple fade. A
  failed or missing animation never leaves a graphic stuck: exits have a hard time limit, and Panic cuts
  everything instantly.
- **One code path.** The preview boxes and the output page run the same engine.

## Tasks, in order

### A. Motion engine (stage package, no look yet)

1. **Library and theme setting.** `packages/stage/src/motion.css` holds the approved presets. `theme.json`
   gains a `motion` section: per layer, the enter classes, the exit class and the transition class, plus a
   named package list so one setting picks Clean, Broadcast, Punchy or Tech wipe. Default is the current
   plain fade, so Studio Gray keeps working until it is updated. Tests for the schema and defaults.
2. **Engine.** On take: number the panes (`--i`, `--n`, first, last, side), measure them (`--pw`, `--ph`,
   `--off-l`, `--off-r`, `--off-u`, `--off-d`) before the first frame, add the enter classes. On exit: add
   the exit classes and remove the graphic when its animations finish, with a hard cap. Taking a graphic
   onto an occupied layer plays the theme's transition with old and new together (the push moves and the
   fixed-title push up). Panic cuts at once. Where `getAnimations` is missing (the test DOM), fall back to
   timers.
3. **Engine tests.** Classes and numbering, measuring, transition wrapper, exit completion and the hard
   cap, panic during an animation, a graphic with no panes, an update with no animation.

### B. Template restructure (one-time, with an approval stop after the first)

4. **Shared pieces and Final score.** Title block, watermark layer, pane markup and part tags, built once in
   `packages/templates/src/shared` and used by Final score first. Compared to the approved mockup, side by
   side, and stopped for review before the other eleven.
5. **Group one:** Matchup preview, Head to head, Player card.
6. **Group two:** Stat leaders, Upcoming schedule, Around the conference, Standings.
7. **Group three:** Full-screen text, Lower third (name), Lower third (topic), Corner bug.

Each template keeps its manifest and fallbacks, passes the lint rule and the smoke render, and is compared
with its mockup.

### C. The theme

8. **themes/extra-point.** `theme.css` tokens (surfaces, text, accent, radius, rule width, watermark
   strength), the fonts (Barlow and Barlow Condensed, already bundled), `theme.json` with the four motion
   packages, the show mark as a placeholder asset. Studio Gray is updated to the same layout with its plain
   tokens and the Clean package.
9. **One-setting switch.** Confirm the theme is chosen by one setting and add a test that flips it.

### D. Proof

10. **Screenshots and motion checks.** Every template across both themes and the fixtures, with and without
    a headline; paused mid-animation frames for each preset family; a take, an update, a transition and a
    Panic during an animation on the real output page.
11. **Docs and report.** Update `packages/stage/README.md`, `themes/*/README.md`, the template guide and
    CHANGELOG. Phase report with the screenshots, how each acceptance criterion was verified and the gaps.

## Done when (from the plan, with the departure noted)

Every template looks finished in the new theme, switching takes one setting, and apart from the one-time
restructure above, no template code changes to support a theme.

## Decisions (2026-12-09)

The three departures above were approved. Also decided: Tech wipe is the Extra Point theme's package (the
other three stay selectable); no score-update animation, since there is no live coverage and scores do
not change on air; Push left matches Push up (fixed title block); the show's logo and brand colors come
later, so placeholders stand in.

## Open questions (as they stood when the plan was written)

- The show's real logo and brand colors have not been supplied. The corner bug and the "The Extra Point"
  tag use the placeholder mark and plain text until they are. Phase 5 can finish without them, but it
  cannot be called done for the show until they are in.
- Every score update was dropped in review, so a changed number swaps with no animation. The only update
  move kept is the standings rows trading places. Confirm that is what you want on air for a basket.
- Push left still fades the new title block in while Push up uses the fixed title block. Confirm, or ask for
  Push left to match.
- Fourteen non-conference teams still have a black or missing color in the data. They matter only when one
  is on air.

## Known risks

- **Fonts before measuring.** The theme loader already waits for fonts, and the engine measures after
  that, so pane widths are right.
- **Slide-from-underneath and push-up depend on a shared title position.** Every template on the Reading
  Pane frame shares it. A template without a title block degrades to the pane moves alone.
- **Headshots are soft at large sizes.** They hold at the sizes drawn. Check on the 1080p player card.
