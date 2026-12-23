import { cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { type Bridge } from '../bridge/src/server.ts';
import {
  Contexts,
  connected,
  newRundown,
  openSide,
  pickGame,
  score,
  startTestBridge,
  take,
  typeFirstPiece,
  openVersions,
} from './harness.ts';

// The built control and output pages, talking through the real bridge, in a real browser.

const SITE = path.resolve('dist/site');
// The demo data has a finished game and a postponed one at WKU. This picks the finished one.
const WKU_FINAL = /LIB \d+ at WKU \d+/;
let bridge: Bridge;
let origin: string;
const pages = new Contexts();

test.beforeEach(async () => {
  bridge = await startTestBridge(SITE);
  origin = `http://127.0.0.1:${bridge.port}`;
});
test.afterEach(async () => {
  await pages.closeAll();
  await bridge.close().catch(() => {});
});

const openOutput = (browser: Parameters<Contexts['openOutput']>[0], query?: string) =>
  pages.openOutput(browser, origin, query);
const openControl = (browser: Parameters<Contexts['openControl']>[0], query?: string) =>
  pages.openControl(browser, origin, query);
const openClassic = (browser: Parameters<Contexts['openControl']>[0]) =>
  pages.openClassic(browser, origin);

test('control page to output page through the bridge: take, update, clear', async ({ browser }) => {
  const out = await openOutput(browser);
  const ctl = await openClassic(browser);
  await expect(out.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  await connected(ctl.page);
  await expect(ctl.page.getByText('Demo data')).toBeVisible();
  await expect(ctl.page.getByTestId('output-seen')).toContainText('Output seen');

  await pickGame(ctl.page, WKU_FINAL);
  await ctl.page.getByLabel(/Headline/).fill('Week 6 results');
  await take(ctl.page);
  await expect(ctl.page.getByTestId('message')).toContainText('Taken: Final score');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(out.page.locator('[data-slot="headline"]')).toHaveText('Week 6 results');
  await expect(score(out.page, 'home')).not.toHaveText('');
  await expect(ctl.page.getByTestId('layer-full')).toContainText('final-score');
  // The logo is the file the data names, loaded from the bridge, not the abbreviation fallback.
  await expect(out.page.locator('[data-slot="home-logo"]')).toBeVisible();
  expect(
    await out.page
      .locator('[data-slot="home-logo"]')
      .evaluate((i: HTMLImageElement) => i.naturalWidth),
  ).toBeGreaterThan(0);
  await out.page.waitForTimeout(700); // the entrance finishes
  await out.page.screenshot({ path: 'test-results/shots/site-output-final-score.png' });
  await ctl.page.screenshot({ path: 'test-results/shots/site-control.png', fullPage: true });

  // Update in place: same element, new headline.
  const element = await out.page.locator('.xp-t-final-score').elementHandle();
  await ctl.page.getByLabel(/Headline/).fill('Corrected headline');
  await ctl.page.getByRole('button', { name: /^Update on air/ }).click();
  await expect(out.page.locator('[data-slot="headline"]')).toHaveText('Corrected headline');
  expect(
    await element?.evaluate(
      (el, now) => el === now,
      await out.page.locator('.xp-t-final-score').elementHandle(),
    ),
  ).toBe(true);

  await ctl.page.getByTestId('layer-full').getByRole('button', { name: 'Clear' }).click();
  await expect(out.page.locator('.xp-t-final-score')).toHaveCount(0);
  expect(out.errors).toEqual([]);
  expect(ctl.errors).toEqual([]);
});

test('keys: Enter takes, U updates, Esc clears the last layer, Shift+Esc cuts everything', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openClassic(browser);
  await connected(ctl.page);
  await pickGame(ctl.page, WKU_FINAL);
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });

  await ctl.page.keyboard.press('Enter');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();

  // A lower third over the full-screen graphic leaves it up.
  await ctl.page.getByRole('tab', { name: /Lower third/ }).click();
  await ctl.page.getByLabel('Name', { exact: true }).fill('Sam Rivera');
  // Typing a name and pressing Enter in the box must NOT take it.
  await ctl.page.getByLabel('Name', { exact: true }).press('Enter');
  await expect(out.page.locator('.xp-t-lower-name')).toHaveCount(0);
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });
  await ctl.page.keyboard.press('Enter');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Sam Rivera');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();

  // Esc clears the lower third, the last thing taken.
  await ctl.page.keyboard.press('Escape');
  await expect(out.page.locator('.xp-t-lower-name')).toHaveCount(0);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();

  // Shift+Esc cuts everything, even from inside a text field.
  await ctl.page.getByLabel('Name', { exact: true }).focus();
  await ctl.page.keyboard.press('Shift+Escape');
  await expect(out.page.locator('.xp-t-final-score')).toHaveCount(0);
});

test('review: a fix is saved, survives a reload, and Shift+Esc cuts air from the Review screen', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openControl(browser);
  await connected(ctl.page);

  // Take a graphic, then leave Live: the app asks, because something is on air.
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'template');
  await ctl.page.getByTestId('tab-live').click();
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });
  await ctl.page.keyboard.press('Enter');
  const onAir = () =>
    ctl.page.evaluate(
      () =>
        Object.values(
          (
            window as unknown as {
              __control: { link: { state(): { layers: Record<string, unknown> } } };
            }
          ).__control.link.state().layers,
        ).filter(Boolean).length,
    );
  await expect.poll(onAir).toBe(1);
  await expect(out.page.locator('.xp-t-bug')).toBeVisible();
  ctl.page.once('dialog', (dialog) => void dialog.accept());
  await ctl.page.getByTestId('tab-data').click();
  await expect(ctl.page.getByTestId('review')).toBeVisible();

  // Panic works from here, with the Live keys gone.
  await ctl.page.keyboard.press('Shift+Escape');
  await expect.poll(onAir).toBe(0);
  await expect(out.page.locator('.xp-t-bug')).toHaveCount(0);

  // Find a player, fix the name for good, and see it saved.
  await ctl.page.getByLabel('Search the data').fill('hale');
  await ctl.page.getByTestId('hits').getByRole('button', { name: 'Marcus Hale' }).click();
  const row = ctl.page.getByTestId('field-players.wku-mbb-0012.displayName');
  await row.getByRole('button', { name: 'Edit' }).click();
  await row.getByRole('textbox').fill('Marc Hale');
  await row.getByRole('button', { name: 'Permanent' }).click();
  await expect(row).toContainText('Marc Hale');
  // Wait until the change is written, not just until the bar says "Saved" (it says so before the
  // edit has even started to save).
  await ctl.page.evaluate(() =>
    (
      window as unknown as { __control: { store: { settled(): Promise<void> } } }
    ).__control.store.settled(),
  );
  await expect(ctl.page.getByTestId('statebar')).toContainText('Saved');

  // A reload keeps it: the state is in the browser's storage.
  await ctl.page.reload();
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-data').click();
  await expect(ctl.page.getByTestId('override-list')).toContainText('Marc Hale');
  await ctl.page.screenshot({ path: 'test-results/shots/site-review.png', fullPage: true });
  expect(ctl.errors).toEqual([]);
});

test('rundown: items draw as thumbnails by the real output page, and the rundown survives a reload', async ({
  browser,
}) => {
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'template');
  const items = ctl.page.getByTestId('items').locator('.item');
  await expect(items.first()).toBeVisible();
  const count = await items.count();
  expect(count).toBeGreaterThan(3);
  // A whole rundown at 1280 wide never scrolls sideways.
  expect(
    await ctl.page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0);

  // The first sport-bound item is a final score: its thumbnail is the output page in static mode,
  // and it has drawn the template, with the score on it.
  const frame = ctl.page.frameLocator('.item .thumb-frame').nth(1);
  await expect(frame.locator('.xp-t-final-score')).toBeVisible({ timeout: 10_000 });
  await expect(frame.locator('[data-slot="home-name"]')).not.toHaveText('');
  await ctl.page.getByTestId('items').scrollIntoViewIfNeeded();
  await ctl.page.screenshot({ path: 'test-results/shots/site-rundown.png', fullPage: true });

  // Add a lower third, type a name, and it goes from blocked to ready.
  await ctl.page.getByLabel('Add an item').fill('lower third: name');
  await ctl.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(ctl.page, 'Sam Rivera');
  await expect(ctl.page.locator('.item.selected .title')).toHaveText('Lower third: Sam Rivera');
  await expect(ctl.page.getByTestId('stage-status')).toHaveText('Ready');
  await ctl.page.evaluate(() =>
    (
      window as unknown as { __control: { store: { settled(): Promise<void> } } }
    ).__control.store.settled(),
  );

  // A reload keeps the rundown.
  await ctl.page.reload();
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  // The lower third and the Blank that comes with it.
  await expect(ctl.page.getByTestId('items').locator('.item')).toHaveCount(count + 2);
  expect(ctl.errors).toEqual([]);
});

test('pointing at the graphic: the real pieces are buttons, and a name or a player is changed from them', async ({
  browser,
}) => {
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'blank');
  await ctl.page.setViewportSize({ width: 1280, height: 1000 });

  // A lower third: the output page reports where its pieces are, and buttons appear over them.
  await ctl.page.getByLabel('Add an item').fill('lower third: name');
  await ctl.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(ctl.page, 'Sam Rivera');
  const stage = ctl.page.frameLocator('[data-testid="stage"] .thumb-frame');
  await expect(stage.locator('[data-slot="name"]')).toHaveText('Sam Rivera', { timeout: 10_000 });
  const slot = ctl.page.getByTestId('slot-name');
  await expect(slot).toBeVisible();
  // The button sits on the piece it names.
  const [button, piece] = await Promise.all([
    slot.boundingBox(),
    ctl.page.locator('[data-testid="stage"] .thumb-frame').boundingBox(),
  ]);
  expect(button!.x).toBeGreaterThanOrEqual(piece!.x);
  expect(button!.y + button!.height).toBeLessThanOrEqual(piece!.y + piece!.height + 1);
  await ctl.page.screenshot({ path: 'test-results/shots/site-slots.png' });

  // The keyboard: Tab-focus the button, Enter opens the menu, type, Escape closes it.
  await slot.focus();
  await ctl.page.keyboard.press('Enter');
  const menu = ctl.page.getByTestId('piece-menu');
  await expect(menu).toBeVisible();
  // The cursor is already in the box, after the name.
  await expect(menu.getByTestId('menu-text-name')).toBeFocused();
  await ctl.page.keyboard.type(' Jr');
  await expect(menu.getByTestId('menu-text-name')).toHaveValue('Sam Rivera Jr');
  await menu.getByTestId('menu-text-name').fill('Samuel Rivera');
  await expect(stage.locator('[data-slot="name"]')).toHaveText('Samuel Rivera');
  await ctl.page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  // The mouse: right-click opens the same menu.
  await slot.click({ button: 'right' });
  await expect(menu).toBeVisible();
  await ctl.page.screenshot({ path: 'test-results/shots/site-piece-menu.png' });
  await ctl.page.keyboard.press('Escape');

  // A player card: click the player, Swap player, point at a name, choose it.
  await ctl.page.getByLabel('Add an item').fill('player card');
  await ctl.page
    .getByTestId('picker')
    .getByRole('button', { name: /^Player card/ })
    .first()
    .click();
  await expect(ctl.page.getByTestId('slot-player').first()).toBeVisible({ timeout: 10_000 });
  const before = await ctl.page.getByTestId('crumb-person-player').textContent();
  await ctl.page.getByTestId('slot-player').first().click();
  await ctl.page.getByTestId('menu-swap').click();
  const rows = ctl.page.getByTestId('roster').locator('button:not(.here)');
  await expect(rows.first()).toBeVisible();
  // A laptop-sized window, like the one the mockup is drawn for.
  await ctl.page.setViewportSize({ width: 1600, height: 960 });
  await ctl.page.screenshot({ path: 'test-results/shots/site-swap.png' });
  // Pointing shows it on the picture, leaving puts it back, and nothing was saved by pointing.
  await rows.first().hover();
  await expect(ctl.page.getByTestId('crumb-person-player')).toHaveText(before!);
  await rows.first().click();
  await expect(ctl.page.getByTestId('swap-panel')).toHaveCount(0);
  await expect(ctl.page.getByTestId('crumb-person-player')).not.toHaveText(before!);
  expect(ctl.errors).toEqual([]);
});

test('Add a graphic: one picture and name for each kind, drawn by the real output page', async ({
  browser,
}) => {
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'blank');
  await ctl.page.setViewportSize({ width: 1600, height: 960 });
  await ctl.page.getByTestId('add-graphic').click();
  const cards = ctl.page.locator('[data-testid="add-pop"] .gallery-card');
  // One card for each of the 12 kinds, and the Blank.
  await expect(cards).toHaveCount(13);
  // No per-sport duplicates: each name appears once.
  const names = await cards.locator('.gallery-name').allTextContents();
  expect(new Set(names).size).toBe(names.length);
  // A card's picture is the real output page showing that graphic.
  const standings = ctl.page.getByTestId('add-standings');
  await expect(standings.frameLocator('.thumb-frame').locator('.st-frame').first()).toBeVisible({
    timeout: 15_000,
  });
  await ctl.page.screenshot({ path: 'test-results/shots/site-gallery.png' });
  // One column that fits inside the list and scrolls up and down.
  const pop = ctl.page.getByTestId('add-pop');
  const [first, second, box] = await Promise.all([
    cards.nth(0).boundingBox(),
    cards.nth(1).boundingBox(),
    pop.boundingBox(),
  ]);
  expect(Math.abs(first!.x - second!.x)).toBeLessThan(2);
  expect(second!.y).toBeGreaterThan(first!.y);
  expect(box!.x + box!.width).toBeLessThanOrEqual(321);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(await pop.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  expect(await pop.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await ctl.page.keyboard.press('Escape');
  await expect(ctl.page.getByTestId('add-pop')).toHaveCount(0);
  await ctl.page.getByTestId('add-graphic').click();
  await standings.click();
  await expect(ctl.page.getByTestId('add-pop')).toHaveCount(0);
  // The graphic, and the Blank that comes with it.
  await expect(ctl.page.getByTestId('items').locator('li')).toHaveCount(2);
  // The sport and game are chosen afterwards from the path bar.
  await expect(ctl.page.getByTestId('crumb-graphic')).toHaveValue('standings');
  expect(ctl.errors).toEqual([]);
});

test('a chosen motion plays on the real output, and a Blank clears the screen with its exit', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'blank');
  await ctl.page.getByTestId('add-graphic').click();
  await ctl.page.getByTestId('add-final-score').click();
  // The Blank came with it, and the Motion chip starts on Auto.
  await expect(ctl.page.getByTestId('items').locator('li')).toHaveCount(2);
  await expect(ctl.page.getByTestId('motion-value')).toHaveText('Auto');
  await ctl.page.getByTestId('motion-chip').locator('summary').click();
  await ctl.page.getByTestId('motion-enter').selectOption('in-drop');
  await expect(ctl.page.getByTestId('motion-value')).toHaveText('In: Drop, pane by pane');
  await ctl.page.setViewportSize({ width: 1280, height: 720 });
  await ctl.page.screenshot({ path: 'test-results/shots/site-motion-chip.png' });
  await ctl.page.getByTestId('tab-live').click();
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });

  await ctl.page.keyboard.press('Enter');
  const graphic = out.page.locator('.xp-t-final-score');
  await expect(graphic).toBeVisible();
  // The producer's choice, not the theme's default (Open from the middle).
  await expect(graphic).toHaveClass(/xp-in-drop/);
  await expect(graphic).not.toHaveClass(/xp-in-open/);
  await expect(ctl.page.getByTestId('layer-full')).toContainText('Final score');

  // Enter on the Blank takes the graphic off, with its exit, and leaves nothing on air.
  await ctl.page.keyboard.press('Enter');
  await expect(graphic).toHaveClass(/xp-out/);
  await expect(graphic).toHaveCount(0, { timeout: 10_000 });
  await expect(ctl.page.getByTestId('layer-full')).not.toContainText('Final score');
  expect(ctl.errors).toEqual([]);
  expect(out.errors).toEqual([]);
});

test('Play runs a graphic’s motion in the editor preview, says what Auto is, and never goes to air', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'blank');
  await ctl.page.getByTestId('add-graphic').click();
  await ctl.page.getByTestId('add-final-score').click();
  const frame = ctl.page.getByTestId('stage').frameLocator('.thumb-frame');
  const graphic = frame.locator('.xp-t-final-score');
  await expect(graphic).toBeVisible();

  await ctl.page.getByTestId('motion-chip').locator('summary').click();
  const enter = ctl.page.getByTestId('motion-enter');
  await expect(enter.locator('option').first()).toHaveText('Auto: Open from the middle');
  await expect(ctl.page.getByTestId('motion-notes')).toHaveCount(0);
  await ctl.page.setViewportSize({ width: 1280, height: 720 });
  await ctl.page.screenshot({ path: 'test-results/shots/site-motion-play.png' });

  // Way in, way out, then the picture is back with its clickable pieces.
  const play = ctl.page.getByTestId('motion-play');
  await play.click();
  await expect(play).toBeDisabled();
  await expect(graphic).toHaveClass(/xp-in-open/);
  await expect(graphic).toHaveClass(/xp-out-close/, { timeout: 10_000 });
  await expect(play).toBeEnabled({ timeout: 10_000 });
  await expect(graphic).toHaveClass(/xp-instant/);
  await expect(ctl.page.getByTestId('slot-layer').locator('button').first()).toBeVisible();

  // A change while it plays ends the run at once and shows the change.
  await play.click();
  await expect(play).toBeDisabled();
  await enter.selectOption('in-drop', { force: true });
  await expect(play).toBeEnabled({ timeout: 1000 });
  await play.click();
  await expect(graphic).toHaveClass(/xp-in-drop/);
  await expect(play).toBeEnabled({ timeout: 15_000 });

  // None of that reached the real output.
  await expect(out.page.locator('.xp-t-final-score')).toHaveCount(0);
  expect(ctl.errors).toEqual([]);
  expect(out.errors).toEqual([]);
});

test('live: a rundown runs to the output from the keys, with a quick fix and a panic', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'template');
  await ctl.page.getByLabel('Add an item').fill('lower third: name');
  await ctl.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(ctl.page, 'Sam Rivera');
  await expect(ctl.page.getByTestId('stage-status')).toHaveText('Ready');
  await ctl.page.getByTestId('tab-live').click();

  const rows = ctl.page.getByTestId('live-items').locator('.live-item');
  const total = await rows.count();
  const lowerAt = (await rows.allTextContents()).findIndex((t) => t.includes('Sam Rivera')) + 1;
  expect(lowerAt).toBeGreaterThan(2);
  await expect(ctl.page.getByTestId('keys-state')).toHaveText('Keys on');
  const key = (k: string) => ctl.page.keyboard.press(k);
  const layers = () =>
    ctl.page.evaluate(() => {
      const state = (
        window as unknown as {
          __control: { link: { state(): { layers: Record<string, { id: string } | null> } } };
        }
      ).__control.link.state();
      return Object.entries(state.layers)
        .filter(([, g]) => g)
        .map(([layer, g]) => `${layer}:${g!.id.split(':')[0]}`)
        .sort();
    });

  // Digits then Enter jump the preview and take nothing. The preview frame is the real output page.
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });
  await key('2');
  await key('Enter');
  await expect(ctl.page.getByTestId('preview-label')).toContainText('· 2');
  expect(await layers()).toEqual([]);
  const preview = ctl.page.frameLocator('.live-frame iframe').first();
  await expect(preview.locator('.xp-t-final-score')).toBeVisible({ timeout: 10_000 });

  // G shows the title-safe guide in the preview only.
  await key('g');
  await expect(preview.locator('.xp-safe-guide')).toBeVisible();
  await key('g');
  await expect(preview.locator('.xp-safe-guide')).toBeHidden();

  // Enter takes: the output and the Program frame both draw it, and the preview moves on.
  await key('Enter');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(
    ctl.page.frameLocator('.live-frame iframe').nth(1).locator('.xp-t-final-score'),
  ).toBeVisible({
    timeout: 10_000,
  });
  await expect(ctl.page.getByTestId('live-item-2')).toContainText('ON AIR');
  await expect(ctl.page.getByTestId('preview-label')).toContainText('· 3');

  // B puts the corner bug up and takes it down again, whatever else is on air.
  await key('b');
  await expect.poll(layers).toEqual(['bug:corner-bug', 'full:final-score']);
  await key('b');
  await expect.poll(layers).toEqual(['full:final-score']);

  // The lower third goes over the full-screen graphic.
  for (const digit of String(lowerAt)) await key(digit);
  await key('Enter');
  await key('Enter');
  await expect(out.page.locator('.xp-t-lower-name')).toBeVisible();
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(out.page.locator('[data-slot="name"]').last()).toHaveText('Sam Rivera');

  // Quick fix: pick the lower third, change the name. Nothing changes on air until U.
  await ctl.page.getByTestId(`live-item-${lowerAt}`).click();
  await openSide(ctl.page);
  await ctl.page
    .locator('[data-testid="quickfix"] input[type="text"]')
    .first()
    .fill('Samuel Rivera');
  await expect(ctl.page.getByTestId(`live-item-${lowerAt}`)).toContainText('Local');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Sam Rivera');
  await key('Escape'); // leaves the box
  await key('u');
  await expect(out.page.locator('.xp-t-lower-name [data-slot="name"]')).toHaveText('Samuel Rivera');
  await expect(ctl.page.getByTestId('message')).toHaveText('Updated 1 graphic on air');

  // The fix is saved on this PC and survives a reload.
  await ctl.page.evaluate(() =>
    (
      window as unknown as { __control: { store: { settled(): Promise<void> } } }
    ).__control.store.settled(),
  );
  await ctl.page.reload();
  await connected(ctl.page);
  await expect(ctl.page.getByTestId(`live-item-${lowerAt}`)).toContainText('Local');
  expect(await ctl.page.getByTestId('live-items').locator('.live-item').count()).toBe(total);

  // Esc clears the layer of the last take; Shift+Esc cuts whatever is left.
  await ctl.page.locator('body').click({ position: { x: 5, y: 5 } });
  await key('Escape');
  await expect(ctl.page.getByTestId('message')).toContainText(/Nothing to clear|Cleared/);
  await key('Shift+Escape');
  await expect(out.page.locator('.xp-t-final-score')).toHaveCount(0);
  await expect(out.page.locator('.xp-t-lower-name')).toHaveCount(0);
  await ctl.page.screenshot({ path: 'test-results/shots/site-live.png', fullPage: true });
  expect(ctl.errors).toEqual([]);
});

/**
 * Chooses a folder the way a person does, from the "Choose a folder" button. The picker is stood in
 * for by a folder inside the browser's private file system, since a headless browser has no dialog.
 * (The page is not reloaded over the stored handle: that crashed Chromium on the GitHub runner.)
 */
async function chooseOpfsFolder(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as { showDirectoryPicker: () => Promise<unknown> }).showDirectoryPicker =
      async () => {
        const opfs = await navigator.storage.getDirectory();
        return opfs.getDirectoryHandle('xp-shared-folder', { create: true });
      };
  });
  await page.getByRole('button', { name: 'Choose a folder' }).click();
}

test('publish: an episode file is written once with a number, and the button says when the rundown changed', async ({
  browser,
}) => {
  const ctl = await openControl(browser);
  await connected(ctl.page);
  await chooseOpfsFolder(ctl.page);
  await expect(ctl.page.getByTestId('statebar')).toContainText('Folder');

  await ctl.page.getByTestId('tab-edit').click();
  await newRundown(ctl.page, 'template');
  const publish = ctl.page.getByRole('button', { name: 'Publish for the control room' });
  await expect(publish).toBeEnabled();
  await expect(ctl.page.getByTestId('publish-status')).toHaveText(
    'Nothing published from this PC yet.',
  );
  ctl.page.once('dialog', (dialog) => void dialog.accept());
  await publish.click();
  await expect(ctl.page.getByTestId('publish-result')).toContainText('Published version 1');
  await expect(ctl.page.getByTestId('publish-status')).toContainText('Nothing has changed since.');

  const files = () =>
    ctl.page.evaluate(async () => {
      const opfs = await navigator.storage.getDirectory();
      const root = await opfs.getDirectoryHandle('xp-shared-folder');
      const dir = await root.getDirectoryHandle('episodes');
      const out: Record<string, { number: number; stamp: { week: string }; items: number }> = {};
      for await (const entry of (
        dir as unknown as { values(): AsyncIterable<{ name: string; getFile(): Promise<File> }> }
      ).values()) {
        const episode = JSON.parse(await (await entry.getFile()).text());
        out[entry.name] = {
          number: episode.number,
          stamp: episode.stamp,
          items: episode.rundown.items.length,
        };
      }
      return out;
    });
  const first = await files();
  expect(Object.keys(first)).toEqual(['episode-001.json']);
  expect(first['episode-001.json']?.stamp.week).toBe('2027-W06');

  // An edit shows as changed; publishing again writes version 2 and leaves version 1 alone.
  await ctl.page.getByLabel('Add an item').fill('lower third: name');
  await ctl.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await expect(ctl.page.getByTestId('publish-status')).toContainText('Changed since.');
  ctl.page.once('dialog', (dialog) => void dialog.accept());
  await publish.click();
  await expect(ctl.page.getByTestId('publish-result')).toContainText('Published version 2');
  const second = await files();
  expect(Object.keys(second).sort()).toEqual(['episode-001.json', 'episode-002.json']);
  expect(second['episode-001.json']).toEqual(first['episode-001.json']);
  // The lower third, and the Blank added after it.
  expect(second['episode-002.json']?.items).toBe((first['episode-001.json']?.items ?? 0) + 2);

  expect(ctl.errors).toEqual([]);
});

test('two rooms: publish from one PC over the bridge, load on another, and a republish waits to be accepted', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const build = await openControl(browser);
  const control = await openControl(browser);
  await connected(build.page);
  await connected(control.page);
  build.page.on('dialog', (dialog) => void dialog.accept());
  const liveCount = () => control.page.getByTestId('live-items').locator('.live-item').count();

  // The build room: a rundown from the show template, published through the bridge.
  await build.page.getByTestId('tab-edit').click();
  await newRundown(build.page, 'template');
  const built = await build.page.getByTestId('items').locator('.item').count();
  await expect(build.page.getByTestId('publish-where')).toContainText('Bridge');
  await build.page.getByRole('button', { name: 'Publish for the control room' }).click();
  await expect(build.page.getByTestId('publish-result')).toContainText('Published version 1');

  // The control room: another browser with its own state, nothing loaded yet.
  await expect(control.page.getByTestId('live-empty')).toBeVisible();
  await openVersions(control.page);
  await control.page.getByRole('button', { name: 'Check for new versions' }).click();
  await expect(control.page.getByTestId('new-version')).toContainText('Version 1');
  await control.page.getByTestId('load').getByRole('button', { name: 'Load version 1' }).click();
  await expect(control.page.getByTestId('load-running')).toContainText('Version 1');
  expect(await liveCount()).toBe(built);

  // Run it from the keys: jump to item 2 and take it.
  await control.page.locator('body').click({ position: { x: 5, y: 5 } });
  await control.page.keyboard.press('2');
  await control.page.keyboard.press('Enter');
  await control.page.keyboard.press('Enter');
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();

  // The producer publishes again. The control room is told and changes nothing.
  await build.page.getByLabel('Add an item').fill('lower third: name');
  await build.page.getByTestId('picker').getByRole('button', { name: 'Lower third: name' }).click();
  await typeFirstPiece(build.page, 'Sam Rivera');
  await build.page.getByRole('button', { name: 'Publish for the control room' }).click();
  await expect(build.page.getByTestId('publish-result')).toContainText('Published version 2');
  await openVersions(control.page);
  await control.page.getByRole('button', { name: 'Check for new versions' }).click();
  await expect(control.page.getByTestId('new-version')).toContainText('was published');
  await expect(control.page.getByTestId('new-version')).toContainText('nothing on air has changed');
  expect(await liveCount()).toBe(built);
  await control.page.setViewportSize({ width: 1280, height: 720 });
  await control.page.screenshot({ path: 'test-results/shots/site-live-newer.png' });
  await openVersions(control.page);
  await control.page.screenshot({ path: 'test-results/shots/site-live-versions.png' });

  // Accepting adds the new item, and the graphic on air is still on air.
  await control.page
    .getByTestId('new-version')
    .getByRole('button', { name: 'Load version 2' })
    .click();
  await expect(control.page.getByTestId('load-running')).toContainText('Version 2');
  expect(await liveCount()).toBe(built + 2);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(control.page.getByTestId('layer-full')).toContainText('Final score');
  await expect(control.page.getByTestId('new-version')).toHaveCount(0);

  // The loaded version is kept on this PC: a reload still runs it.
  await control.page.evaluate(() =>
    (
      window as unknown as { __control: { store: { settled(): Promise<void> } } }
    ).__control.store.settled(),
  );
  await control.page.reload();
  await connected(control.page);
  await expect(control.page.getByTestId('load-running')).toContainText('Version 2');
  expect(await liveCount()).toBe(built + 2);
  expect(build.errors).toEqual([]);
  expect(control.errors).toEqual([]);
});

test('an output that reloads gets what is on air back, without animating', async ({ browser }) => {
  const out = await openOutput(browser);
  const ctl = await openClassic(browser);
  await connected(ctl.page);
  await pickGame(ctl.page, WKU_FINAL);
  await take(ctl.page);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();

  await out.page.reload();
  const redrawn = out.page.locator('.xp-t-final-score');
  await expect(redrawn).toBeVisible();
  await expect(score(out.page, 'home')).not.toHaveText('');
  await expect(redrawn).not.toHaveClass(/xp-enter/);
});

test('the output page is transparent for OBS, and green or key when asked', async ({ browser }) => {
  const background = (page: Page, selector: string) =>
    page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundColor);
  const clear = await openOutput(browser, 'bridge=auto');
  await expect(clear.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  expect(await background(clear.page, 'html')).toBe('rgba(0, 0, 0, 0)');
  expect(await background(clear.page, 'body')).toBe('rgba(0, 0, 0, 0)');
  expect(await background(clear.page, '.xp-stage')).toBe('rgba(0, 0, 0, 0)');

  const green = await openOutput(browser, 'bridge=auto&mode=green');
  await expect(green.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  expect(await background(green.page, '.xp-stage')).toBe('rgb(0, 177, 64)');

  const key = await openOutput(browser, 'bridge=auto&mode=key');
  await expect(key.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  expect(await background(key.page, '.xp-stage')).toBe('rgb(0, 0, 0)');
  // An unknown mode falls back to transparent rather than showing something odd.
  const odd = await openOutput(browser, 'bridge=auto&mode=nonsense');
  await expect(odd.page.locator('body')).toHaveAttribute('data-mode', 'transparent');
});

test('one setting switches the look: ?theme= loads that theme and its motion', async ({
  browser,
}) => {
  const read = (page: Page) =>
    page.evaluate(() => ({
      theme: document.querySelector<HTMLLinkElement>('link[data-theme]')?.dataset['theme'],
      tag: getComputedStyle(document.documentElement).getPropertyValue('--show-tag').trim(),
      radius: getComputedStyle(document.documentElement).getPropertyValue('--radius').trim(),
    }));

  // With nothing named, the show's own look. Studio Gray is the one setting away.
  const gray = await openOutput(browser, 'bridge=auto&theme=studio-gray');
  await expect(gray.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  expect(await read(gray.page)).toEqual({ theme: 'Studio Gray', tag: '', radius: '10px' });

  const xp = await openOutput(browser, 'bridge=auto');
  await expect(xp.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  expect(await read(xp.page)).toEqual({
    theme: 'The Extra Point',
    tag: "'The Extra Point'",
    radius: '6px',
  });

  // The control page passes the same setting to its previews and to the output links it shows.
  const ctl = await openControl(browser, 'theme=studio-gray');
  const frame = ctl.page.locator('iframe[src*="static=1"]').first();
  await expect(frame).toHaveAttribute('src', /theme=studio-gray/);
});

test('with no data the control page says so, and clear and panic still work', async ({
  browser,
}) => {
  const bare = await mkdtemp(path.join(tmpdir(), 'xp-nodata-'));
  await cp(SITE, bare, { recursive: true, filter: (src) => !src.includes(`${path.sep}data`) });
  const other = await startTestBridge(bare);
  try {
    const url = `http://127.0.0.1:${other.port}`;
    const out = await pages.openPage(browser, `${url}/output/?bridge=auto`, {
      width: 1920,
      height: 1080,
    });
    const full = await pages.openPage(browser, `${url}/control/?bridge=auto`);
    // The full app says why, and points at the basic page.
    await expect(full.page.getByRole('alert')).toContainText('latest-data pointer');
    await expect(full.page.getByRole('link', { name: 'the basic page' })).toBeVisible();
    const ctl = await pages.openPage(browser, `${url}/control/?bridge=auto&classic=1`);
    await expect(ctl.page.getByRole('alert')).toContainText('latest-data pointer');
    await connected(ctl.page);
    // A lower third needs no data, so the operator is never locked out.
    await ctl.page.getByRole('tab', { name: /Lower third/ }).click();
    await ctl.page.getByLabel('Name', { exact: true }).fill('Sam Rivera');
    await take(ctl.page);
    await expect(out.page.locator('.xp-t-lower-name')).toBeVisible();
    await ctl.page.getByRole('button', { name: /PANIC/ }).click();
    await expect(out.page.locator('.xp-t-lower-name')).toHaveCount(0);
  } finally {
    await other.close();
  }
});

test('after one visit the pages open with the server gone, and reconnect when it returns', async ({
  browser,
}) => {
  const out = await openOutput(browser);
  const ctl = await openClassic(browser);
  await connected(ctl.page);
  const kept = async (page: Page) =>
    page.evaluate(async () => {
      await navigator.serviceWorker.ready;
      const names = await caches.keys();
      const urls: string[] = [];
      for (const name of names)
        for (const r of await (await caches.open(name)).keys()) urls.push(new URL(r.url).pathname);
      return urls;
    });
  // The worker installs after the first load, then keeps the app and the data.
  await expect
    .poll(() => kept(ctl.page), { timeout: 15_000 })
    .toEqual(
      expect.arrayContaining([
        '/control/',
        '/output/',
        '/data/latest.json',
        '/data/assets/logos/wku.svg',
      ]),
    );
  await expect
    .poll(() => kept(out.page), { timeout: 15_000 })
    .toEqual(expect.arrayContaining(['/themes/studio-gray/theme.css']));

  // Unplug: stop the bridge entirely, so nothing can be served and no socket can connect.
  const port = bridge.port;
  await bridge.close();

  await ctl.page.reload();
  await expect(ctl.page.getByText('Demo data')).toBeVisible(); // data came from the cache
  await expect(ctl.page.getByRole('radio', { name: /at WKU/ }).first()).toBeVisible();
  await expect(ctl.page.getByTestId('link-status')).not.toContainText('Connected');

  await out.page.reload();
  await expect(out.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
  await expect(out.page.locator('.xp-stage')).toBeVisible();

  // Plug back in on the same port. Both pages find the bridge again by themselves.
  bridge = await startTestBridge(SITE, port);
  await expect(ctl.page.getByTestId('link-status')).toContainText('Connected', { timeout: 15_000 });
  await pickGame(ctl.page, WKU_FINAL);
  await take(ctl.page);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible({ timeout: 15_000 });
});
