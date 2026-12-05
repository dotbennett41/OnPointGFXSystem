# Screenshots and layout checks

Every template has a list of edge cases in `packages/templates/src/cases.ts`: the longest school
names, a missing logo, three-digit scores, a headline that needs two lines, a game that was not
played, and so on. Each case is drawn in a real browser at 1920×1080 and checked.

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

The pictures land in `test-results/shots/`. Look at them. A check that passes can still look wrong.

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
