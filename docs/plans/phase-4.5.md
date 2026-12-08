# Phase 4.5 plan: control app UI pass

**Status: draft, waiting for approval. Nothing here is built.** Written 2026-12-08 after the first
real click-through of Phase 4 ("the basics all work well; the entire UI will need to change") and a
reference UI the program lead liked.

Mockup (private link, three screens): https://claude.ai/artifact/Ls3KPqYLYHuwEohWwAx73C

This phase is not in docs/plan.md. It is a re-layout of the control app plus one new feature
(click the graphic to change what it shows). It sits between Phase 4 and Phase 5, and the new look
is the control app's own, not the Extra Point theme (that is Phase 5, and it styles the graphics,
not this app).

## What the usability run and the reference showed

- The Rundown screen is a long list of tall cards. There is no large preview of the selected item, and
  changing who a graphic is about happens in a form, away from the graphic.
- The folder, export, import and "This PC" controls take a full strip above everything else.
- Every row repeats "Ready" and "Images saved for offline", which hides the rows that matter.
- On Live, Preview and Program are stacked, so Take is far down the page.
- The reference builds around one big preview, a path of choices (Graphic, Layout, Subject), and
  clicking a piece of the graphic to get a menu for that piece, including a swap-player panel with
  search, a team chip and the roster by number.

## What does not change

- **The key map (Shift+Esc still cuts everything), and everything Live does.** Same keys, same director, same layers.
  Redesign around them, not through them.
- State, rundown items, resolvers, publish, load, the bridge and the output page. A rundown item is
  still `{template, choices, text}`. Saved rundowns and published episodes still load.
- No schema break. No new dependency without asking first. No new server.
- Nothing at show time uses AI.

## Design rules for the phase

- **Nothing works only on hover or right-click.** Tap and click open the same menu as right-click.
  Every menu action is also reachable from the path bar or a plain form ("More options"), so a phone,
  a touch screen and the keyboard all work.
- **Logic is plain TypeScript, tested directly**, with the Preact screens as thin views, as in Phase 4.
- **Preview iframes stay non-focusable.** Click targets are an overlay drawn by the control app on top
  of the preview, never events passed into the iframe, so a stray key still cannot reach the output.
- **Editing and Live stay separate.** Changing who a graphic is about happens in Edit only. Live keeps
  Quick fix. Switching Live to Edit still asks first if something is on air.

## Tasks, in order

Each step is reviewable on its own and starts on "go".

1. **Shell and navigation.** One top bar: show, sport, search (Ctrl K), data chip (week, pulled when,
   Refresh data), Settings menu (shared folder, "This PC", Export, Import), an **Edit / Live** switch,
   and **one Clear button**, always visible at the top right. Review moves under the data chip ("Data") instead of a tab.
   Today there are two cut-everything buttons (top and bottom of Live). The bottom one goes: nothing
   destructive twice within arm's reach. The top-right button is the only one, labelled just
   "Clear", and does what Shift+Esc does today (the key itself does not change). Done when every
   control from today's strip is still reachable and the existing key and panic tests pass unchanged.
2. **Rundown workspace.** Compact list on the left (thumbnail, title, graphic type, status dot; text
   only for warning or blocked). The selected item is a large preview in the centre, drawn by the
   real output page. A path bar above it: Graphic, Stats from, Players (or Game, Team, depending on
   the template). Undo, Redo, Duplicate, Hide a piece. Today's edit panel stays as "More options".
   Done when a 9-item rundown can be built and edited without scrolling the page sideways at 1280 px.
3. **Click targets in the templates.** Each template marks its pieces with `data-xp-slot` (for example
   `left-player`, `right-player`, `team`, `text`, `stat-row`). This is additive: no template changes
   how it draws. The output page's static mode reports each slot's rectangle; the control app draws
   an outline and label over it. A lint test requires every template to declare its slots, and a
   screenshot test shows each is findable. Done when all 12 templates pass the slot lint and their
   screenshot baselines are unchanged.
4. **Piece menu.** Click, tap, right-click or Enter on a slot opens a menu for that piece. Contents
   come from a pure function of the item and the slot (player: swap, own photo, show for season or a
   game, hide; team: change team; text: edit text; game: pick game). Done when each slot kind has a
   menu, covered by tests for mouse, touch, right-click and keyboard.
5. **Swap-player panel.** Search any player, a team chip with "Another team", the roster listed by
   jersey number and position. Players that would block the graphic (no stats, no shared stats) are
   flagged before you pick; players with no headshot are flagged as a warning. Pointing at a name
   previews it on the graphic without committing; choosing commits. Done when swapping either side
   of a Head to head, or a Player card, takes three clicks or fewer from the graphic.
6. **Fast duplicates.** "Duplicate, same team, next player" and "Make the right player the same
   team". Done when five WKU player cards can be built without picking the team twice.
7. **Live layout.** Preview and Program side by side, the Take row (Take, Update on air, Bug, Guide)
   below, the layer list, and Quick fix on the right. No second Clear button. Done when the whole Live
   screen fits at 1280 by 720 with Take visible without scrolling.
8. **Touch and phone pass.** Tap targets of at least 44 px in Edit, menus that fit a tablet, no
   hover-only functions. Done when the Edit screen works on a tablet-sized window by touch alone.
9. **Tests, report, docs.** The Phase 4 browser tests are re-pointed at the new layout. New tests for
   steps 2 to 6. Update docs/running-the-graphics.md, the usability script, screenshots and
   CHANGELOG. Write docs/phase-4.5-report.md.

## Open questions

1. **Sport.** Today each item has its own sport. The mockup shows a sport chip in the top bar. Should
   it set the default sport for new items and the search, with each item still free to differ?
   (Recommended: yes.)
2. **Review.** Under the data chip, as in the mockup, or kept as a third tab?
3. **Hover preview in the swap panel.** Preview without committing (recommended), or only on click?
4. **"Hide a piece".** Today's "hide optional pieces" checkboxes become this menu. Keep both?
5. **Per-layer Clear buttons.** The layer list on Live has a Clear button for each layer (Full screen,
   Lower third, Bug). They also say "Clear", next to the single top-right Clear that cuts everything.
   Keep them but rename (for example "Off"), make them keys-only (Esc), or leave as is?
6. **Out of scope for this phase:** a timeline and play controls, camera-position options, and a
   vertical 9:16 output. All three are in the reference and none are needed for the weekly show.

## Risks

- **Slots are the one change that touches the templates.** Mitigation: attributes only, screenshot
  baselines must not change, and each template keeps drawing correctly with every slot missing.
- **Rewriting screens breaks the Phase 4 browser tests.** Mitigation: tests are re-pointed in step 9,
  and the key and panic tests are run unchanged after step 1 and again after step 7.
- **The look will change again with Phase 5 and the usability run.** Mitigation: all colours and sizes
  go through the existing CSS tokens, so a later restyle is a stylesheet change.
- **Scope.** Steps 1, 2 and 7 are the re-layout and give most of the benefit. Steps 3 to 6 are the
  click-to-edit feature and can ship after them if time is short.

## Order I would build in

1 → 2 → 7 first (the new layout, everything still works as before), then 3 → 4 → 5 → 6 (click to
edit), then 8 and 9.
