# Screenshots and layout checks

Every template has a list of edge cases in `packages/templates/src/cases.ts`: the longest school
names, a missing logo, three-digit scores, a headline that needs two lines, a game that was not
played, and so on. Each case is drawn in a real browser at 1920×1080 and checked, once in each theme. Studio Gray's
pictures keep their plain names, and The Extra Point's end in `@extra-point`.

## What is checked on every run

- No text is cut off or wider than its box.
- Everything stays inside the title-safe area (5% in from each edge).
- Text contrast is at least 4.5 to 1.
- Nothing on screen is chroma green.
- The page logged no errors, and only the warnings a case is supposed to produce.

These checks need no approved images, so they run everywhere, on a laptop and in CI:

```bash
npx playwright install chromium   # once
npx playwright test
```

Each full-screen template also has an `on-court` case: its busiest case on the basketball background,
so text is checked where it sits on a picture.

The motion tests (`motion.spec.ts`) also take stills part way through each package's moves, for
every template, and the site tests catch the real output page mid-take and mid-lower-third.
The pictures land in `test-results/shots/`. Look at them. A check that passes can still look wrong.

## The pictures in docs

`docs/phase-5-screenshots/` is made from those stills. After changing how a template looks, take
them again, in this order (the first command empties `test-results`):

```bash
npx playwright test --project=templates
npx playwright test --project=site --output test-results/site
npm run docs:shots
```

`scripts/docs-screenshots.ts` lists which test case each picture is.

## Approved images

Pixel comparison catches the change nobody meant to make, such as a font that stopped loading or
a margin that moved. Approved images live in `packages/templates/e2e/baselines/`.

**They are recorded in CI, never on a laptop.** Fonts and anti-aliasing differ between machines,
so an image recorded on a Mac would fail on the CI machine for no real reason.

When CI fails because a picture changed:

1. Open the failed run, download the **template-screenshots** artifact, and look at the new
   images next to the `-diff.png` and `-expected.png` files.
2. If the change is wrong, fix the template. Push again.
3. If the change is right, open **Actions → Approve screenshots → Run workflow** on `main`,
   type `APPROVE`, and run it. It records new images on a CI machine and commits them.

The first time, there are no approved images, so CI runs only the layout checks. After you have
looked at the screenshots from a green CI run and are happy, run **Approve screenshots** once to
start the record.

A commit made by a workflow does not start another CI run. Push any small change, or re-run CI
by hand, to confirm the new images pass.

To compare locally against the approved images, which will only match if your machine renders
exactly like CI's, run `XP_COMPARE=1 npx playwright test`. Never update the images locally.

## Smoke render of real data

The edge cases above are made-up data. The **Smoke render** workflow draws every template from the
real snapshot on the data branch, so a template that cannot draw this week's data shows up before
anyone opens the app. It runs by itself after every successful weekly pull, and by hand from
**Actions → Smoke render → Run workflow**.

For each sport that has games it builds every template the way the control app does (this week's
final score, the standings table, around the conference, the upcoming schedule, a matchup preview,
stat leaders, a player card for the team's leader for the season and for the last game, a player card for an opponent's player from a
box score, and head to head against the next opponent's leader), plus the four manual-text
templates. The pictures and a report are attached to the run (Artifacts, `smoke-render`), and the
report is on the run's summary page.

- **Drawn**: the data passed the template's own schema and the page drew it without an error.
- **Skipped**: the snapshot has nothing for it (no conference game in the last seven days, no box
  score yet, a sport with no player stats). The reason is in the report. Skipped is not a failure.
- **Failed**: the template threw, drew data its own schema rejects, or logged an error. The run goes red.

Layout findings on real data (text at its smallest size, content outside the title-safe area, a
team with no colors, a logo that did not load) are listed in the report but do not fail the run:
real names and numbers are not ours to change. A team with no colors is fixed once in
`config/teams.json` under `colors`.

To run it on your own machine after a local pull (needs `./data`):

```bash
npx playwright test --project=smoke
```
