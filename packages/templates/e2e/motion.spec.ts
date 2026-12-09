import { expect, test, type Page } from '@playwright/test';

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
