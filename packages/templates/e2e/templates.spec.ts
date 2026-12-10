import { expect, test, type Page } from '@playwright/test';
import { allCases } from '../src/cases.ts';
import { layoutFacts } from './layout-facts.ts';

// Layout checks in a real browser for every template and every edge case, plus a screenshot of
// each. The checks are the safety net: they fail when text overflows, content leaves the
// title-safe area, text is hard to read on a team color, or the theme uses chroma green.
//
// Screenshots go to test-results/shots for people to look at. They are compared against approved
// images only when XP_COMPARE=1, and approved images are recorded in CI (see docs/screenshots.md).

/** Cases that are supposed to say something in the log, and a word it must contain. */
const EXPECTED_LOGS: Record<string, string[]> = {
  'broken-logo': ['did not load'],
  'no-logo-no-record': ['do not stand out'].slice(0, 0),
  // A key can also be "template/case", for a case id another template uses too.
  'standings/fourteen-rows-ties': ['no team colors'],
  'standings/fourteen-rows-headline': ['no team colors'],
  'standings/on-court': ['no team colors'],
  'standings/fourteen-rows': ['no team colors'],
  'standings/no-logos-no-colors': ['no team colors', 'did not load'],
  'around-the-conference/eight-games': ['no team colors'],
  'around-the-conference/eight-games-headline': ['no team colors'],
  'around-the-conference/home-team-not-playing': ['no team colors'],
  'around-the-conference/no-logos-no-colors': ['no team colors', 'did not load'],
  'upcoming-schedule/no-logos-no-colors': ['no team colors', 'did not load'],
  'lower-third-topic/no-logo-no-colors': ['no team colors'],
  'lower-third-name/team-no-logo-no-colors': ['no team colors'],
  'lower-third-topic/broken-logo': ['did not load'],
  'corner-bug/broken-logo': ['did not load'],
  'full-screen-text/no-logo-no-colors': ['no team colors'],
  'full-screen-text/broken-logo': ['did not load'],
  'player-card/broken-headshot': ['did not load'],
  'player-card/no-logo-no-colors': ['no team colors'],
  'stat-leaders/no-logo-no-colors-broken-logo': ['no team colors', 'did not load'],
  'matchup-preview/no-logo-no-colors-broken-logo': ['no team colors', 'did not load'],
  'head-to-head/broken-headshot-and-no-colors': ['did not load', 'no team colors'],
};

async function open(page: Page, template: string, id: string, extra = '') {
  await page.goto(`/packages/templates/preview/index.html?template=${template}&case=${id}${extra}`);
  await page.waitForFunction(() => window.__preview?.done === true);
  const result = await page.evaluate(() => window.__preview);
  expect(result.error, 'the preview threw').toBeNull();
  return result;
}

// Every case is drawn in both themes: the same templates, and only the theme setting differs. Studio
// Gray keeps the original file names, so its approved images stay where they are.
const THEMES = ['studio-gray', 'extra-point'] as const;

for (const theme of THEMES)
  for (const c of allCases) {
    const suffix = theme === 'studio-gray' ? '' : `@${theme}`;
    test(`${c.template} / ${c.id}${suffix}`, async ({ page }, info) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const { logs } = await open(page, c.template, c.id, `&theme=${theme}`);

      const facts = await layoutFacts(page);

      expect.soft(facts.overflowFit, 'text that did not fit even at its smallest').toEqual([]);
      expect.soft(facts.clipped, 'text wider than its box').toEqual([]);
      expect.soft(facts.outsideSafe, 'content outside the title-safe area').toEqual([]);
      expect.soft(facts.lowContrast, 'text under 4.5 to 1 on its background').toEqual([]);
      expect.soft(facts.greenish, 'chroma green in a graphic').toEqual([]);
      expect(errors).toEqual([]);

      const expectedKey = `${c.template}/${c.id}` in EXPECTED_LOGS ? `${c.template}/${c.id}` : c.id;
      const wanted = EXPECTED_LOGS[expectedKey] ?? [];
      for (const word of wanted) expect(logs.join('\n')).toContain(word);
      if (!(expectedKey in EXPECTED_LOGS)) {
        // Unexpected warnings in a clean case are a sign the data or the theme is off.
        const noise = logs.filter((l) => !l.startsWith('info'));
        expect.soft(noise, 'log lines from a case that should be clean').toEqual([]);
      }

      await page.screenshot({ path: `test-results/shots/${c.template}-${c.id}${suffix}.png` });
      if (process.env['XP_COMPARE'] === '1') {
        await expect(page).toHaveScreenshot(`${c.template}-${c.id}${suffix}.png`, {
          maxDiffPixelRatio: 0.002,
        });
      }
      info.annotations.push({ type: 'log', description: logs.join(' | ') });
    });
  }

test.describe('output modes', () => {
  test('green mode fills the stage with chroma green, key mode is white on black', async ({
    page,
  }) => {
    await open(page, 'final-score', 'full', '&mode=green');
    expect(
      await page.evaluate(
        () => getComputedStyle(document.querySelector('.xp-stage')!).backgroundColor,
      ),
    ).toBe('rgb(0, 177, 64)');
    await open(page, 'final-score', 'full', '&mode=key');
    const key = await page.evaluate(() => ({
      bg: getComputedStyle(document.querySelector('.xp-stage')!).backgroundColor,
      filter: getComputedStyle(document.querySelector('.xp-layers')!).filter,
    }));
    expect(key).toEqual({ bg: 'rgb(0, 0, 0)', filter: 'brightness(0) invert(1)' });
    await page.screenshot({ path: 'test-results/shots/mode-key.png' });
  });

  test('transparent mode leaves the page behind visible', async ({ page }) => {
    await open(page, 'lower-third-name', 'name-and-title');
    const bg = await page.evaluate(
      () => getComputedStyle(document.querySelector('.xp-stage')!).backgroundColor,
    );
    expect(bg).toBe('rgba(0, 0, 0, 0)');
  });

  test('the title-safe guide draws only when asked', async ({ page }) => {
    await open(page, 'final-score', 'full');
    expect(await page.locator('.xp-safe-guide').isVisible()).toBe(false);
    await open(page, 'final-score', 'full', '&guide=1');
    expect(await page.locator('.xp-safe-guide').isVisible()).toBe(true);
  });
});
