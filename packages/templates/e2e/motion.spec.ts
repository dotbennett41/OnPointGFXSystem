import { expect, test, type Page } from '@playwright/test';
import { allCases } from '../src/cases.ts';

// Motion in a real browser: a graphic comes in, leaves, is replaced by another and is cut by Panic,
// with the Tech wipe package. The still frames go to test-results/shots for people to look at.
// These check that the stage never gets stuck, not how the motion looks: that was reviewed by eye.

async function open(page: Page, extra = '') {
  await page.goto(
    `/packages/templates/preview/index.html?template=final-score&case=full&motion=tech-wipe${extra}`,
  );
  await page.waitForFunction(() => window.__preview?.done === true);
  expect(await page.evaluate(() => window.__preview.error)).toBeNull();
  // Start from an empty stage: the preview puts its own case up with no animation.
  await page.evaluate(() => window.__preview.stage?.panic());
}

/** Mount a case and take it, as the output page does: fit first, then take. */
const take = (page: Page, caseId: string) =>
  page.evaluate((id) => {
    const stage = window.__preview.stage!;
    const graphic = window.__preview.mountCase!('final-score', id);
    document.getElementById('host')!.append(graphic.element); // measured on the page, as on air
    graphic.fit();
    graphic.element.remove();
    stage.take('full', graphic);
  }, caseId);

const onStage = (page: Page) => page.locator('[data-layer="full"] > .xp-graphic').count();

test.describe('tech wipe on final score', () => {
  test('comes in, settles with nothing left moving, and leaves', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await take(page, 'full');
    await page.waitForTimeout(450);
    await page.screenshot({ path: 'test-results/shots/motion-final-score-enter.png' });
    // Every move ends, and the graphic is left in its true place.
    await page.waitForFunction(
      () =>
        document
          .querySelector('[data-layer="full"] .xp-graphic')!
          .getAnimations({ subtree: true })
          .every(
            (a) => a.effect!.getTiming().iterations === Infinity || a.playState === 'finished',
          ),
      undefined,
      { timeout: 6000 },
    );
    await page.screenshot({ path: 'test-results/shots/motion-final-score-in.png' });
    const panes = await page
      .locator('[data-p="pane"]')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).transform));
    expect(panes.every((t) => t === 'none' || t === 'matrix(1, 0, 0, 1, 0, 0)')).toBe(true);

    await page.evaluate(() => window.__preview.stage!.clear('full'));
    await page.waitForTimeout(500);
    await page.screenshot({ path: 'test-results/shots/motion-final-score-exit.png' });
    await expect.poll(() => onStage(page), { timeout: 6000 }).toBe(0);
    expect(errors).toEqual([]);
  });

  test('replaces one graphic with the next, and only the new one stays', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await take(page, 'full');
    await page.waitForTimeout(1800);
    await take(page, 'headline');
    await page.waitForTimeout(700);
    expect(await onStage(page)).toBe(2); // old panes still leaving under the title
    await page.screenshot({ path: 'test-results/shots/motion-final-score-push-up-1.png' });
    await page.waitForTimeout(900);
    await page.screenshot({ path: 'test-results/shots/motion-final-score-push-up-2.png' });
    await expect.poll(() => onStage(page), { timeout: 8000 }).toBe(1);
    await expect(page.locator('[data-layer="full"]')).not.toHaveClass(/xp-tr-/);
    expect(errors).toEqual([]);
  });

  test('Panic cuts everything in the middle of a move', async ({ page }) => {
    await open(page);
    await take(page, 'full');
    await page.waitForTimeout(300);
    await take(page, 'headline');
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__preview.stage!.panic());
    expect(await onStage(page)).toBe(0);
    await expect(page.locator('[data-layer="full"]')).not.toHaveClass(/xp-tr-/);
  });
});

// ---- Every template, in every motion package ----
// For each of the four packages and each of the twelve templates: take it, let it settle, check that
// nothing is left half-moved, clear it, and check that Panic cuts it in the middle of a move.
// A still of the mid-move goes to test-results/shots for people to look at.

const LAYER: Record<string, 'full' | 'lower' | 'bug'> = {
  'lower-third-name': 'lower',
  'lower-third-topic': 'lower',
  'corner-bug': 'bug',
};
const PACKAGES = ['clean', 'broadcast', 'punchy', 'tech-wipe'] as const;
const firstCase = new Map<string, string>();
for (const c of allCases) if (!firstCase.has(c.template)) firstCase.set(c.template, c.id);

for (const pkg of PACKAGES) {
  for (const [template, caseId] of firstCase) {
    const layer = LAYER[template] ?? 'full';
    test.describe(`${pkg}`, () => {
      test(`${template}: in, settled, out, and cut by Panic`, async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.goto(
          `/packages/templates/preview/index.html?template=${template}&case=${caseId}&motion=${pkg}`,
        );
        await page.waitForFunction(() => window.__preview?.done === true);
        await page.evaluate(() => window.__preview.stage?.panic());

        const takeIt = () =>
          page.evaluate(
            ([t, id, l]) => {
              const stage = window.__preview.stage!;
              const graphic = window.__preview.mountCase!(t!, id!);
              document.getElementById('host')!.append(graphic.element);
              graphic.fit();
              graphic.element.remove();
              stage.take(l as 'full', graphic);
            },
            [template, caseId, layer],
          );
        const count = () => page.locator(`[data-layer="${layer}"] > .xp-graphic`).count();

        await takeIt();
        await page.waitForTimeout(450);
        await page.screenshot({ path: `test-results/shots/motion-${template}-${pkg}-mid.png` });
        await page.waitForFunction(
          (l) =>
            [...document.querySelectorAll(`[data-layer="${l}"] .xp-graphic`)].every((g) =>
              g
                .getAnimations({ subtree: true })
                .every(
                  (a) =>
                    a.effect!.getTiming().iterations === Infinity || a.playState === 'finished',
                ),
            ),
          layer,
          { timeout: 8000 },
        );
        await page.screenshot({ path: `test-results/shots/motion-${template}-${pkg}-in.png` });

        // Settled means every tagged part is in its true place: not offset, scaled or clipped.
        const stuck = await page.locator(`[data-layer="${layer}"] [data-p]`).evaluateAll((els) =>
          els
            .map((el) => {
              const s = getComputedStyle(el);
              // sl-pill centers itself with a transform of its own, so it is never at identity.
              const ownTransform = el.classList.contains('sl-pill');
              const moved =
                !ownTransform &&
                s.transform !== 'none' &&
                s.transform !== 'matrix(1, 0, 0, 1, 0, 0)';
              // A finished wipe leaves an inset of all zeros, which shows everything.
              const insets = s.clipPath.match(/^inset\((.*)\)$/)?.[1]?.match(/-?[\d.]+/g) ?? [];
              const clipped = s.clipPath !== 'none' && insets.some((n) => parseFloat(n) !== 0);
              return moved || clipped
                ? `${el.className} ${moved ? s.transform : ''} ${clipped ? s.clipPath : ''}`
                : null;
            })
            .filter(Boolean),
        );
        expect(stuck, 'parts left moved or clipped after settling').toEqual([]);

        await page.evaluate((l) => window.__preview.stage!.clear(l as 'full'), layer);
        await expect.poll(count, { timeout: 8000 }).toBe(0);

        // Panic in the middle of a move leaves nothing on screen and nothing mid-transition.
        await takeIt();
        await page.waitForTimeout(250);
        await page.evaluate(() => window.__preview.stage!.panic());
        expect(await count()).toBe(0);
        await expect(page.locator(`[data-layer="${layer}"]`)).not.toHaveClass(/xp-tr-/);
        expect(errors).toEqual([]);
      });
    });
  }
}

// ---- Taking one full-screen graphic over another, in every package ----
// Each pair mixes a graphic with a title block and one without, since the push moves keep the title
// block in place when both have one. After each take only the new graphic may stay, and Panic in the
// middle of a transition must leave a clean stage.

const PAIRS: [string, string][] = [
  ['final-score', 'stat-leaders'],
  ['stat-leaders', 'standings'],
  ['standings', 'full-screen-text'],
  ['full-screen-text', 'final-score'],
  ['player-card', 'head-to-head'],
  ['upcoming-schedule', 'around-the-conference'],
];

for (const pkg of PACKAGES) {
  test(`${pkg}: one graphic taken over another, six pairs, then Panic mid-transition`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `/packages/templates/preview/index.html?template=final-score&case=full&motion=${pkg}`,
    );
    await page.waitForFunction(() => window.__preview?.done === true);
    await page.evaluate(() => window.__preview.stage?.panic());
    const takeIt = (template: string) =>
      page.evaluate(
        ([t, id]) => {
          const graphic = window.__preview.mountCase!(t!, id!);
          document.getElementById('host')!.append(graphic.element);
          graphic.fit();
          graphic.element.remove();
          window.__preview.stage!.take('full', graphic);
        },
        [template, firstCase.get(template)!],
      );
    const count = () => page.locator('[data-layer="full"] > .xp-graphic').count();

    await takeIt(PAIRS[0]![0]);
    for (const [, next] of PAIRS) {
      await page.waitForTimeout(1500);
      await takeIt(next);
      // Whichever way it moves, the transition ends with only the new graphic and no leftover state.
      await expect.poll(count, { timeout: 10000 }).toBe(1);
      await expect(page.locator('[data-layer="full"]')).not.toHaveClass(/xp-tr-/, {
        timeout: 10000,
      });
      expect(
        await page.locator('[data-layer="full"] > .xp-graphic').getAttribute('class'),
      ).toContain('xp-t-');
    }
    await page.screenshot({ path: `test-results/shots/motion-transitions-${pkg}.png` });

    await takeIt('standings');
    await page.waitForTimeout(300);
    await takeIt('final-score');
    await page.waitForTimeout(400);
    await page.evaluate(() => window.__preview.stage!.panic());
    expect(await count()).toBe(0);
    await expect(page.locator('[data-layer="full"]')).not.toHaveClass(/xp-tr-/);
    expect(errors).toEqual([]);
  });
}

// ---- The Extra Point theme's own rule: matchup preview into head to head ----
// The first graphic closes to the middle and is gone, then the second opens from the middle. This
// uses the theme's real theme.json, so the rule is checked where it is written.

test('matchup preview into head to head: the first closes, then the second opens', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/packages/templates/preview/index.html?template=final-score&case=full');
  await page.waitForFunction(() => window.__preview?.done === true);
  await page.evaluate(() => window.__preview.stage?.panic());
  const takeIt = (template: string) =>
    page.evaluate(
      ([t, id]) => {
        const graphic = window.__preview.mountCase!(t!, id!);
        document.getElementById('host')!.append(graphic.element);
        graphic.fit();
        graphic.element.remove();
        window.__preview.stage!.take('full', { ...graphic, template: t });
      },
      [template, firstCase.get(template)!],
    );
  const onStage = () => page.locator('[data-layer="full"] > .xp-graphic');

  await takeIt('matchup-preview');
  await page.waitForTimeout(2500);
  await takeIt('head-to-head');
  // The first is leaving by itself: no push, and the second is not on the stage yet.
  await expect(onStage()).toHaveCount(1);
  await expect(onStage().first()).toHaveClass(/xp-t-matchup/);
  await expect(onStage().first()).toHaveClass(/xp-out-close/);
  await expect(page.locator('[data-layer="full"]')).not.toHaveClass(/xp-tr-/);
  // Then the second opens from the middle, alone.
  await expect(onStage().first()).toHaveClass(/xp-t-h2h/, { timeout: 8000 });
  await expect(onStage().first()).toHaveClass(/xp-in-open/);
  await expect(onStage()).toHaveCount(1);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'test-results/shots/motion-pair-matchup-h2h.png' });

  // Panic while the first is closing means the second never turns up.
  await takeIt('matchup-preview');
  await page.waitForTimeout(2500);
  await takeIt('head-to-head');
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__preview.stage!.panic());
  await page.waitForTimeout(2500);
  await expect(onStage()).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ---- The background stays put between graphics ----
// Two full-screen graphics for the same sport taken back to back, in every package: the court comes
// up once and is never faded out and in again. It goes only after the last graphic has left.

for (const pkg of PACKAGES) {
  test(`${pkg}: the court stays up from one graphic to the next, and goes after the last`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `/packages/templates/preview/index.html?template=final-score&case=on-court&motion=${pkg}&theme=extra-point`,
    );
    await page.waitForFunction(() => window.__preview?.done === true);
    await page.evaluate(() => window.__preview.stage?.panic());

    const takeIt = (template: string) =>
      page.evaluate((t) => {
        const graphic = window.__preview.mountCase!(t, 'on-court');
        document.getElementById('host')!.append(graphic.element);
        graphic.fit();
        graphic.element.remove();
        window.__preview.stage!.take('full', graphic);
      }, template);
    const court = () =>
      page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('.xp-back-sheet')]
          .filter((s) => s.classList.contains('xp-on'))
          .map((s) => ({ bg: s.dataset['bg'], opacity: Number(getComputedStyle(s).opacity) })),
      );

    await takeIt('final-score');
    await page.waitForTimeout(800); // the fade-in is done
    expect(await court()).toEqual([{ bg: 'mbb', opacity: 1 }]);

    await takeIt('standings'); // the transition between them plays
    for (const wait of [200, 400, 600, 800]) {
      await page.waitForTimeout(wait);
      expect(await court(), `${wait} ms into the transition`).toEqual([{ bg: 'mbb', opacity: 1 }]);
    }
    await page.screenshot({ path: `test-results/shots/motion-court-${pkg}-between.png` });

    await page.waitForFunction(
      () => document.querySelectorAll('[data-layer="full"] > .xp-graphic').length === 1,
      undefined,
      { timeout: 10000 },
    );
    await page.evaluate(() => window.__preview.stage!.clear('full'));
    await expect.poll(async () => (await court()).length, { timeout: 8000 }).toBe(0);
    expect(errors).toEqual([]);
  });
}

// Two title blocks share one place during a push. Read together they are a smear, so at any moment
// only one may be readable, apart from the short roll from one to the other.
test('a push never shows two titles at once, and an exit takes the title with it', async ({
  page,
}) => {
  await page.goto('/packages/templates/preview/index.html?template=final-score&case=headline');
  await page.waitForFunction(() => window.__preview?.done === true);
  await page.evaluate(() => window.__preview.stage!.panic());
  const take = (template: string, id: string) =>
    page.evaluate(
      ([t, c]) => window.__preview.stage!.take('full', window.__preview.mountCase!(t!, c!)),
      [template, id],
    );
  /** Freezes everything this far into the move and says how visible each title and bar is. */
  const at = (ms: number) =>
    page.evaluate((time) => {
      const layer = document.querySelector('[data-layer="full"]')!;
      for (const a of layer.getAnimations({ subtree: true })) {
        if (a.playState === 'finished') continue; // the first graphic's own entrance, long done
        a.pause();
        a.currentTime = time;
      }
      const shown = (el: Element) => {
        let opacity = 1;
        for (let n: Element | null = el; n && n !== layer; n = n.parentElement)
          opacity *= Number(getComputedStyle(n).opacity);
        const word = el.querySelector('.xp-w');
        if (word) {
          const mask = word.getBoundingClientRect();
          const text = word.firstElementChild!.getBoundingClientRect();
          if (text.top >= mask.bottom - 4 || text.bottom <= mask.top + 4) return 0;
        }
        return opacity;
      };
      const all = (part: string) =>
        [...layer.querySelectorAll(`[data-p~="head"] [data-p~="${part}"]`)].map(shown);
      return { titles: all('title'), rules: all('rule') };
    }, ms);

  await take('final-score', 'headline');
  await page.waitForTimeout(2500);
  await take('stat-leaders', 'team-with-headshots');
  for (const ms of [0, 300, 600, 850]) {
    const { titles, rules } = await at(ms);
    expect(titles, `titles at ${ms} ms`).toEqual([1, 0]);
    expect(rules, `bars at ${ms} ms`).toEqual([1, 0]);
  }
  const end = await at(2400);
  expect(end.titles).toEqual([0, 1]);
  expect(end.rules).toEqual([0, 1]);

  await page.evaluate(() => window.__preview.stage!.panic());
  await take('stat-leaders', 'team-with-headshots');
  await page.waitForTimeout(2500);
  await page.evaluate(() => window.__preview.stage!.clear('full'));
  expect((await at(300)).titles).toEqual([1]);
  expect((await at(1400)).titles).toEqual([0]);
});

// Exits and pushes move the tagged parts. A piece outside all of them would sit still and then vanish.
test('every visible piece of every template belongs to a part that motion moves', async ({
  page,
}) => {
  for (const [template, id] of firstCase) {
    await page.goto(`/packages/templates/preview/index.html?template=${template}&case=${id}`);
    await page.waitForFunction(() => window.__preview?.done === true);
    const loose = await page.evaluate(() => {
      const parts = ['pane', 'head', 'lt', 'bug', 'plate'].map((p) => `[data-p~="${p}"]`).join();
      return [...document.querySelectorAll<HTMLElement>('.xp-graphic *')]
        .filter((el) => el.offsetWidth > 0 && el.offsetHeight > 0)
        .filter((el) => !el.closest(parts) && !el.querySelector(parts))
        .map((el) => el.className);
    });
    expect(loose, template).toEqual([]);
  }
});

// The entrance zoom once ended every logo at the pane watermark's opacity, which switched on the logo tile
// that the theme had switched off.
test('after the entrance, the logos behind a photo keep the opacity the theme gives them', async ({
  page,
}) => {
  await page.goto('/packages/templates/preview/index.html?template=final-score&case=full');
  await page.waitForFunction(() => window.__preview?.done === true);
  await page.evaluate(() => {
    window.__preview.stage!.panic();
    window.__preview.stage!.take(
      'full',
      window.__preview.mountCase!('stat-leaders', 'team-with-headshots'),
    );
  });
  await page.waitForTimeout(2500);
  const seen = await page.evaluate(() => {
    const token = (name: string) =>
      Number(getComputedStyle(document.querySelector('.xp-photo')!).getPropertyValue(name));
    const all = (selector: string) => [
      ...new Set(
        [...document.querySelectorAll(selector)].map((el) => Number(getComputedStyle(el).opacity)),
      ),
    ];
    return {
      zoomed: document.querySelector('.xp-p-wm-zoom') !== null,
      logo: all('.xp-photo-logo'),
      tile: all('.xp-photo-tile'),
      logoToken: token('--photo-logo-opacity'),
      tileToken: token('--photo-tile-opacity'),
    };
  });
  expect(seen.zoomed).toBe(true);
  expect(seen.logo).toEqual([seen.logoToken]);
  expect(seen.tile).toEqual([seen.tileToken]);
  expect(Math.min(seen.logoToken, seen.tileToken)).toBe(0);
});
