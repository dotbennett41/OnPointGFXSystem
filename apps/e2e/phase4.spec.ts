import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { type Bridge } from '../bridge/src/server.ts';
import {
  Contexts,
  connected,
  newRundown,
  openSide,
  startTestBridge,
  typeFirstPiece,
  openVersions,
} from './harness.ts';

// Phase 4's "done when", as a test. Two browsers stand in for two PCs (each has its own state), the
// real bridge carries the episode and the program messages, and the output is a third page.
//
//   A person who has not seen the app builds a 10-item rundown from the snapshot, fixes two seeded
//   data errors, publishes it from one PC, loads it on a second, runs it to the output using only
//   the keys, and makes one quick fix. Panic clear works from any state.
//
// The person is replaced here by a script, so "without help" is not tested: that is the usability
// run (docs/phase-4-usability.md), which needs a real person.

const SITE = path.resolve('dist/site');
const pages = new Contexts();
let bridge: Bridge | null = null;
let origin = '';
let copy = '';

test.beforeEach(async () => {
  // A copy of the sample site whose data has two mistakes in it.
  copy = await mkdtemp(path.join(tmpdir(), 'xp-phase4-'));
  await cp(SITE, copy, { recursive: true });
  const file = path.join(copy, 'data', 'season', '2026-27.json');
  const season = JSON.parse(await readFile(file, 'utf8'));
  season.players['wku-mbb-0012'].displayName = 'Markus Hail'; // should be Marcus Hale
  season.teams['liberty'].school = 'Libertty'; // should be Liberty
  await writeFile(file, JSON.stringify(season));
  bridge = await startTestBridge(copy);
  origin = `http://127.0.0.1:${bridge.port}`;
});
test.afterEach(async () => {
  await pages.closeAll();
  await bridge?.close().catch(() => {});
});

const settled = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __control: { store: { settled(): Promise<void> } } }
    ).__control.store.settled(),
  );
const onAir = (page: Page) =>
  page.evaluate(() =>
    Object.entries(
      (
        window as unknown as {
          __control: { link: { state(): { layers: Record<string, { id: string } | null> } } };
        }
      ).__control.link.state().layers,
    )
      .filter(([, g]) => g)
      .map(([layer]) => layer)
      .sort(),
  );

async function fixField(page: Page, search: string, hit: string, path: string, value: string) {
  await page.getByLabel('Search the data').fill(search);
  await page.getByTestId('hits').getByRole('button', { name: hit }).first().click();
  const row = page.getByTestId(`field-${path}`);
  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByRole('textbox').fill(value);
  await row.getByRole('button', { name: 'Permanent' }).click();
  await expect(row).toContainText(value);
}

test('done when: build, fix two errors, publish, load on a second PC, run from the keys, quick fix', async ({
  browser,
}) => {
  const out = await pages.openOutput(browser, origin);
  const build = await pages.openControl(browser, origin);
  const control = await pages.openControl(browser, origin);
  await connected(build.page);
  await connected(control.page);
  build.page.on('dialog', (dialog) => void dialog.accept());
  const key = (k: string) => control.page.keyboard.press(k);

  // Build room: a rundown from the show template, topped up to 10 items.
  await build.page.getByTestId('tab-edit').click();
  await newRundown(build.page, 'template');
  await build.page.getByLabel('Add an item').fill('lower third: name');
  await build.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(build.page, 'Sam Rivera');
  await build.page.getByLabel('Add an item').fill('lower third: name');
  await build.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(build.page, 'Pat Lee');
  const rows = build.page.getByTestId('items').locator('.item');
  expect(await rows.count()).toBeGreaterThanOrEqual(10);
  // The two mistakes are visible in the rundown before anyone fixes them.
  await expect(rows.filter({ hasText: 'Markus Hail' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Libertty' }).first()).toBeVisible();

  // Fix them in Review (permanent overrides), then the rundown shows the right names.
  await build.page.getByTestId('tab-data').click();
  await fixField(
    build.page,
    'markus',
    'Markus Hail',
    'players.wku-mbb-0012.displayName',
    'Marcus Hale',
  );
  await fixField(build.page, 'libertty', 'Libertty', 'teams.liberty.school', 'Liberty');
  await build.page.screenshot({ path: 'test-results/shots/phase4-review.png', fullPage: true });
  await build.page.getByTestId('tab-edit').click();
  await expect(rows.filter({ hasText: 'Marcus Hale' })).toHaveCount(1);
  await expect(rows.filter({ hasText: 'Markus Hail' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'Libertty' })).toHaveCount(0);
  const built = await rows.count();
  await expect(build.page.locator('.item .thumb-frame').first()).toBeVisible();
  await build.page.waitForTimeout(1500); // let the thumbnails draw
  await build.page.screenshot({ path: 'test-results/shots/phase4-rundown.png', fullPage: true });

  // Publish. The version carries the two fixes.
  await build.page.getByRole('button', { name: 'Publish for the control room' }).click();
  await expect(build.page.getByTestId('publish-result')).toContainText('Published version 1');
  await settled(build.page);

  // Control room: load it. This PC has made no fixes of its own, so the names must come from the version.
  await openVersions(control.page);
  await control.page.getByRole('button', { name: 'Check for new versions' }).click();
  await control.page.getByTestId('load').getByRole('button', { name: 'Load version 1' }).click();
  await expect(control.page.getByTestId('load-running')).toContainText('Version 1');
  const live = control.page.getByTestId('live-items').locator('.live-item');
  expect(await live.count()).toBe(built);
  await expect(live.filter({ hasText: 'Marcus Hale' })).toHaveCount(1);
  await expect(live.filter({ hasText: 'Libertty' })).toHaveCount(0);

  // From here on, keys only (one click to give the window the keyboard, as an operator would).
  await control.page.locator('body').click({ position: { x: 5, y: 5 } });
  await expect(control.page.getByTestId('keys-state')).toHaveText('Keys on');
  await key('b'); // corner bug
  await expect(out.page.locator('.xp-t-bug')).toBeVisible();
  await key('2');
  await key('Enter'); // jump to item 2 (the final score)
  await key('Enter'); // take it
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(out.page.locator('.xp-t-final-score')).toContainText('Liberty');
  await expect(out.page.locator('.xp-t-final-score')).not.toContainText('Libertty');
  expect(await onAir(control.page)).toEqual(['bug', 'full']);

  // The player card, by number, and the lower third over it.
  const texts = await live.allTextContents();
  const cardAt = texts.findIndex((t) => t.includes('Marcus Hale')) + 1;
  const lowerAt = texts.findIndex((t) => t.includes('Sam Rivera')) + 1;
  for (const digit of String(cardAt)) await key(digit);
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-player')).toContainText('Marcus Hale');
  for (const digit of String(lowerAt)) await key(digit);
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Sam Rivera');
  expect(await onAir(control.page)).toEqual(['bug', 'full', 'lower']);

  await out.page.waitForTimeout(1000);
  await control.page.waitForTimeout(500);
  await control.page.screenshot({ path: 'test-results/shots/phase4-live.png', fullPage: true });

  // At 1280 by 720, the size of a small laptop, Take is on screen with no scrolling.
  await control.page.setViewportSize({ width: 1280, height: 720 });
  await control.page.evaluate(() => window.scrollTo(0, 0));
  await control.page.screenshot({ path: 'test-results/shots/phase4-live-720.png' });
  const takeBox = await control.page.getByRole('button', { name: /^Take/ }).boundingBox();
  expect(takeBox!.y + takeBox!.height).toBeLessThanOrEqual(720);

  // One quick fix, made in this room: the lower third's name. Nothing changes on air until U.
  await control.page.getByTestId(`live-item-${lowerAt}`).click();
  await openSide(control.page);
  await control.page
    .locator('[data-testid="quickfix"] input[type="text"]')
    .first()
    .fill('Samuel Rivera');
  await expect(control.page.getByTestId(`live-item-${lowerAt}`)).toContainText('Local');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Sam Rivera');
  await key('Escape'); // leaves the box
  await key('u');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Samuel Rivera');
  // The fix is local: the build room's rundown still says Sam.
  await expect(rows.filter({ hasText: 'Sam Rivera' })).toHaveCount(1);

  // Esc clears the last take (the lower third), Shift+Esc cuts what is left.
  await key('Escape');
  await expect(out.page.locator('.xp-t-lower-name')).toHaveCount(0);
  await expect(out.page.locator('.xp-t-player')).toBeVisible();
  await key('Shift+Escape');
  await expect(out.page.locator('.xp-t-player')).toHaveCount(0);
  await expect(out.page.locator('.xp-t-final-score')).toHaveCount(0);
  await expect(out.page.locator('.xp-t-bug')).toHaveCount(0);
  expect(await onAir(control.page)).toEqual([]);
  expect(control.errors).toEqual([]);
  expect(build.errors).toEqual([]);
});

/** A control page with its own rundown (the show template and one lower third), on the Live screen. */
async function runningPc(browser: Parameters<Contexts['openControl']>[0]) {
  const ctl = await pages.openControl(browser, origin);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'template');
  await ctl.page.getByLabel('Add an item').fill('lower third: name');
  await ctl.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(ctl.page, 'Sam Rivera');
  await ctl.page.getByTestId('tab-live').click();
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });
  const rows = await ctl.page.getByTestId('live-items').locator('.live-item').allTextContents();
  return { ctl, lowerAt: rows.findIndex((t) => t.includes('Sam Rivera')) + 1 };
}

test('the Extra Point theme on the real output page: motion runs, and Panic cuts it mid-move', async ({
  browser,
}) => {
  const out = await pages.openOutput(browser, origin, 'bridge=auto&theme=extra-point');
  const { ctl, lowerAt } = await runningPc(browser);
  const key = (k: string) => ctl.page.keyboard.press(k);
  const drawn = out.page.locator('[class*="xp-t-"]');

  // The full-screen graphic plays its Tech wipe entrance: it is in motion mode, and a still caught
  // part way through shows panes that have not all arrived.
  await key('2');
  await key('Enter');
  await key('Enter');
  const graphic = out.page.locator('.xp-t-final-score');
  await expect(graphic).toBeVisible();
  await expect(graphic).toHaveClass(/xp-motion/);
  await out.page.waitForTimeout(350);
  await out.page.screenshot({ path: 'test-results/shots/site-extra-point-mid-take.png' });
  // Every move ends: nothing is left running (the stage keeps its classes, so wait on the animations).
  await out.page.waitForFunction(
    () =>
      document
        .querySelector('.xp-t-final-score')!
        .getAnimations({ subtree: true })
        .every((a) => a.playState === 'finished'),
    undefined,
    { timeout: 8000 },
  );
  await out.page.screenshot({ path: 'test-results/shots/site-extra-point-final-score.png' });

  // The lower third rolls in over it and is cut with the rest.
  for (const digit of String(lowerAt)) await key(digit);
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-lower-name')).toBeVisible();
  await out.page.waitForTimeout(300);
  await out.page.screenshot({ path: 'test-results/shots/site-extra-point-lower-mid.png' });
  await key('Shift+Escape');
  await expect(ctl.page.getByTestId('message')).toHaveText('Panic: everything cut');
  await expect(drawn).toHaveCount(0);

  // Panic in the middle of the entrance: nothing appears late.
  await key('2');
  await key('Enter');
  await key('Enter');
  await key('Shift+Escape');
  await out.page.waitForTimeout(1500);
  await expect(drawn).toHaveCount(0);
  expect(ctl.errors).toEqual([]);
});

test('panic clear works from every state', async ({ browser }) => {
  const out = await pages.openOutput(browser, origin);
  const { ctl, lowerAt } = await runningPc(browser);
  const key = (k: string) => ctl.page.keyboard.press(k);
  const nothingDrawn = () => expect(out.page.locator('[class*="xp-t-"]')).toHaveCount(0);
  const panicAndCheck = async () => {
    await key('Shift+Escape');
    await expect(ctl.page.getByTestId('message')).toHaveText('Panic: everything cut');
    await nothingDrawn();
    expect(await onAir(ctl.page)).toEqual([]);
  };

  // 1. Nothing on air.
  await panicAndCheck();

  // 2. One layer.
  await key('1');
  await key('Enter');
  await key('Enter'); // the corner bug
  await expect(out.page.locator('.xp-t-bug')).toBeVisible();
  await panicAndCheck();

  // 3. All three layers.
  await key('b');
  await key('2');
  await key('Enter');
  await key('Enter');
  for (const digit of String(lowerAt)) await key(digit);
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-lower-name')).toBeVisible();
  expect(await onAir(ctl.page)).toEqual(['bug', 'full', 'lower']);
  await panicAndCheck();

  // 4. In the middle of a transition: the take is still entering when the cut arrives.
  await key('2');
  await key('Enter');
  await key('Enter');
  await key('Shift+Escape');
  await expect(ctl.page.getByTestId('message')).toHaveText('Panic: everything cut');
  await nothingDrawn();
  await out.page.waitForTimeout(1200); // longer than any entrance: nothing may appear late
  await nothingDrawn();
  expect(await onAir(ctl.page)).toEqual([]);

  // 5. With the output disconnected: the cut still reaches the bridge, so an output that comes back
  //    does not draw what was on air.
  await key('2');
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await out.page.close();
  await key('Shift+Escape');
  await expect(ctl.page.getByTestId('message')).toHaveText('Panic: everything cut');
  expect(await onAir(ctl.page)).toEqual([]);
  const back = await pages.openOutput(browser, origin);
  await expect(back.page.locator('.xp-stage')).toBeVisible();
  await back.page.waitForTimeout(500);
  await expect(back.page.locator('[class*="xp-t-"]')).toHaveCount(0);

  // 6. With the bridge down the key says so instead of pretending, and nothing breaks.
  await bridge!.close();
  await key('Shift+Escape');
  await expect(ctl.page.getByTestId('message')).toContainText('Not sent');
  expect(ctl.errors).toEqual([]);
});

test('after loading, the control room runs with the bridge gone, and reconnects when it returns', async ({
  browser,
}) => {
  const out = await pages.openOutput(browser, origin);
  const build = await pages.openControl(browser, origin);
  const control = await pages.openControl(browser, origin);
  await connected(build.page);
  await connected(control.page);
  build.page.on('dialog', (dialog) => void dialog.accept());
  await build.page.getByTestId('tab-edit').click();
  await newRundown(build.page, 'template');
  await build.page.getByRole('button', { name: 'Publish for the control room' }).click();
  await expect(build.page.getByTestId('publish-result')).toContainText('Published version 1');
  await openVersions(control.page);
  await control.page.getByRole('button', { name: 'Check for new versions' }).click();
  await control.page.getByTestId('load').getByRole('button', { name: 'Load version 1' }).click();
  await expect(control.page.getByTestId('load-running')).toContainText('Version 1');
  const live = control.page.getByTestId('live-items').locator('.live-item');
  const count = await live.count();
  await settled(control.page);

  // The worker keeps the app after the first visit.
  await expect
    .poll(
      () =>
        control.page.evaluate(async () => {
          await navigator.serviceWorker.ready;
          const urls: string[] = [];
          for (const name of await caches.keys())
            for (const r of await (await caches.open(name)).keys())
              urls.push(new URL(r.url).pathname);
          return urls;
        }),
      { timeout: 15_000 },
    )
    .toEqual(expect.arrayContaining(['/control/', '/output/', '/data/latest.json']));

  const port = bridge!.port;
  await bridge!.close();
  await control.page.reload();
  await expect(control.page.getByTestId('load-running')).toContainText('Version 1');
  expect(await live.count()).toBe(count);
  // The preview is drawn by the cached output page, with no network at all.
  await expect(
    control.page.frameLocator('.live-frame iframe').first().locator('.xp-t-bug'),
  ).toBeVisible({ timeout: 15_000 });
  await expect(control.page.getByTestId('link-status')).not.toContainText('Connected');

  // The cut says it was not sent. Then the bridge returns and the keys work again.
  await control.page.locator('body').click({ position: { x: 5, y: 5 } });
  await control.page.keyboard.press('Shift+Escape');
  await expect(control.page.getByTestId('message')).toContainText('Not sent');
  bridge = await startTestBridge(copy, port);
  await expect(control.page.getByTestId('link-status')).toContainText('Connected', {
    timeout: 15_000,
  });
  await control.page.keyboard.press('Enter');
  await expect(out.page.locator('.xp-t-bug')).toBeVisible({ timeout: 15_000 });
  expect(control.errors).toEqual([]);
});

// The same flow against the real snapshot in ./data, after a real weekly pull. Run by hand:
//
//   XP_ACCEPT=1 npx playwright test --project=site phase4
//
// It builds the rundown from the show template, publishes it from one PC, loads it on a second and
// takes the first item that can be drawn. It reports which items are blocked and why, because on real
// data a blocked item is a finding for the producer, not a test failure.
test('real data: the show template builds, publishes, loads and takes', async ({ browser }) => {
  test.skip(process.env['XP_ACCEPT'] !== '1', 'Set XP_ACCEPT=1 to run against real data');
  const real = path.resolve('dist/acceptance');
  const { execFileSync } = await import('node:child_process');
  execFileSync('node', ['scripts/build-site.ts', '--data', 'data', '--out', 'dist/acceptance'], {
    stdio: 'inherit',
  });
  await bridge?.close();
  bridge = await startTestBridge(real);
  origin = `http://127.0.0.1:${bridge.port}`;

  const out = await pages.openOutput(browser, origin);
  const build = await pages.openControl(browser, origin);
  const control = await pages.openControl(browser, origin);
  await connected(build.page);
  await connected(control.page);
  build.page.on('dialog', (dialog) => void dialog.accept());
  await build.page.getByTestId('tab-edit').click();
  await newRundown(build.page, 'template');
  const rows = build.page.getByTestId('items').locator('.item');
  const built = await rows.count();
  expect(built).toBeGreaterThan(0);
  console.log(
    `Real snapshot: ${built} items. ${await build.page.getByTestId('summary').textContent()}`,
  );
  await build.page.getByRole('button', { name: 'Publish for the control room' }).click();
  await expect(build.page.getByTestId('publish-result')).toContainText('Published version 1');

  await openVersions(control.page);
  await control.page.getByRole('button', { name: 'Check for new versions' }).click();
  await control.page.getByTestId('load').getByRole('button', { name: 'Load version 1' }).click();
  // The control room has the same real data, so no stamp warning stops the load.
  await expect(control.page.getByTestId('load-running')).toContainText('Version 1');
  await expect(control.page.getByTestId('mismatch')).toHaveCount(0);
  const live = control.page.getByTestId('live-items').locator('.live-item');
  expect(await live.count()).toBe(built);
  const blocked = await control.page.locator('.live-item.blocked .what').allTextContents();
  console.log(`Blocked on real data: ${blocked.length ? blocked.join(' | ') : 'none'}`);

  await control.page.locator('body').click({ position: { x: 5, y: 5 } });
  await control.page.keyboard.press('Enter');
  await expect(control.page.getByTestId('on-air-count')).toBeVisible();
  await control.page.keyboard.press('Shift+Escape');
  await expect(control.page.getByTestId('message')).toHaveText('Panic: everything cut');
  expect(out.errors).toEqual([]);
});
