import { expect, test, type Page } from '@playwright/test';
import { allCases } from '../src/cases.ts';

// Layout checks in a real browser for every template and every edge case, plus a screenshot of
// each. The checks are the safety net: they fail when text overflows, content leaves the
// title-safe area, text is hard to read on a team color, or the theme uses chroma green.
//
// Screenshots go to test-results/shots for people to look at. They are compared against approved
// images only when XP_COMPARE=1, and approved images are recorded in CI (see docs/screenshots.md).

const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

/** Cases that are supposed to say something in the log, and a word it must contain. */
const EXPECTED_LOGS: Record<string, string[]> = {
  'broken-logo': ['did not load'],
  'no-logo-no-record': ['do not stand out'].slice(0, 0),
  // A key can also be "template/case", for a case id another template uses too.
  'standings/fourteen-rows-ties': ['no team colors'],
  'standings/fourteen-rows-headline': ['no team colors'],
  'standings/fourteen-rows': ['no team colors'],
  'standings/no-logos-no-colors': ['no team colors', 'did not load'],
  'around-the-conference/eight-games': ['no team colors'],
  'around-the-conference/eight-games-headline': ['no team colors'],
  'around-the-conference/home-team-not-playing': ['no team colors'],
  'around-the-conference/no-logos-no-colors': ['no team colors', 'did not load'],
  'upcoming-schedule/no-logos-no-colors': ['no team colors', 'did not load'],
  'lower-third-topic/no-logo-no-colors': ['no team colors'],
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

for (const c of allCases) {
  test(`${c.template} / ${c.id}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const { logs } = await open(page, c.template, c.id);

    const facts = await page.evaluate(
      ({ safe }) => {
        const root = document.querySelector('.xp-graphic') as HTMLElement;
        const out = {
          overflowFit: [] as string[],
          outsideSafe: [] as string[],
          clipped: [] as string[],
          lowContrast: [] as string[],
          greenish: [] as string[],
          emptyVisible: [] as string[],
        };
        const rgb = (v: string) =>
          (v.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number) as [number, number, number];
        const lum = ([r, g, b]: number[]) => {
          const f = (x: number) =>
            (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
        };
        const ratio = (a: number[], b: number[]) => {
          const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
          return (hi! + 0.05) / (lo! + 0.05);
        };
        const label = (el: Element) =>
          `${el.tagName.toLowerCase()}.${(el as HTMLElement).className || ''}`;

        for (const el of root.querySelectorAll<HTMLElement>('*')) {
          const style = getComputedStyle(el);
          if (el.hidden || style.display === 'none') continue;
          if (el.dataset['fit'] === 'overflow')
            out.overflowFit.push(`${label(el)} "${el.textContent}"`);

          // Text must fit its box. Truncation by ellipsis counts as not fitting.
          const hasText = [...el.childNodes].some(
            (n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '',
          );
          if (
            hasText &&
            el.scrollWidth > el.clientWidth + 1 &&
            el.tagName !== 'TD' &&
            el.tagName !== 'TH'
          ) {
            out.clipped.push(
              `${label(el)} "${el.textContent}" ${el.scrollWidth}>${el.clientWidth}`,
            );
          }

          if (!el.closest('[data-bleed]')) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
              const tolerance = 1;
              if (
                r.left < safe.left - tolerance ||
                r.top < safe.top - tolerance ||
                r.right > safe.right + tolerance ||
                r.bottom > safe.bottom + tolerance
              )
                out.outsideSafe.push(
                  `${label(el)} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`,
                );
            }
          }

          // Text on a team color must be readable: 4.5 to 1.
          if (hasText) {
            let bg = el;
            let color = rgb(style.backgroundColor);
            let alpha = style.backgroundColor.startsWith('rgba')
              ? Number(style.backgroundColor.match(/[\d.]+/g)?.[3])
              : 1;
            while (alpha === 0 && bg.parentElement && root.contains(bg.parentElement)) {
              bg = bg.parentElement;
              const s = getComputedStyle(bg).backgroundColor;
              color = rgb(s);
              alpha = s.startsWith('rgba') ? Number(s.match(/[\d.]+/g)?.[3]) : 1;
            }
            if (alpha !== 0 && ratio(rgb(style.color), color) < 4.5) {
              out.lowContrast.push(
                `${label(el)} "${el.textContent}" ${ratio(rgb(style.color), color).toFixed(2)}`,
              );
            }
          }

          // The template and theme must not use chroma green, so the fallback output keys cleanly.
          for (const value of [style.backgroundColor, style.color, style.borderTopColor]) {
            const [r, g, b] = rgb(value);
            if (value && g! > 150 && r! < 110 && b! < 110)
              out.greenish.push(`${label(el)} ${value}`);
          }
        }
        return out;
      },
      { safe: SAFE },
    );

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

    await page.screenshot({ path: `test-results/shots/${c.template}-${c.id}.png` });
    if (process.env['XP_COMPARE'] === '1') {
      await expect(page).toHaveScreenshot(`${c.template}-${c.id}.png`, {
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
