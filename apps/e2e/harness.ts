import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { startBridge, type Bridge } from '../bridge/src/server.ts';

// Shared by the browser tests of the built site. The output runs in its own browser context, like
// OBS's browser source: separate from the control page, so only the bridge connects them.

export async function startTestBridge(root: string, port = 0): Promise<Bridge> {
  return startBridge({
    port,
    host: '127.0.0.1',
    root,
    stateDir: await mkdtemp(path.join(tmpdir(), 'xp-bridge-')),
  });
}

export class Contexts {
  readonly #opened: BrowserContext[] = [];

  async openPage(
    browser: Browser,
    url: string,
    viewport = { width: 1280, height: 900 },
    options: { hasTouch?: boolean } = {},
  ) {
    const context = await browser.newContext({ viewport, ...options });
    this.#opened.push(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(url);
    return { page, context, errors };
  }

  openOutput(browser: Browser, origin: string, query = 'bridge=auto&bg=checker') {
    return this.openPage(browser, `${origin}/output/?${query}`, { width: 1920, height: 1080 });
  }

  openControl(browser: Browser, origin: string, query = 'bridge=auto') {
    return this.openPage(browser, `${origin}/control/?${query}`);
  }

  /** The control page on a tablet held upright, with touch and no mouse. */
  openTablet(browser: Browser, origin: string, query = 'bridge=auto') {
    return this.openPage(
      browser,
      `${origin}/control/?${query}`,
      { width: 820, height: 1180 },
      { hasTouch: true },
    );
  }

  /** The Phase 1 page on its own (pick a game, take, update, clear). */
  openClassic(browser: Browser, origin: string, query = 'bridge=auto') {
    return this.openControl(browser, origin, `${query}&classic=1`);
  }

  async closeAll(): Promise<void> {
    await Promise.all(this.#opened.splice(0).map((c) => c.close()));
  }
}

export const connected = (page: Page) =>
  expect(page.getByTestId('link-status')).toContainText('Connected');
export const take = (page: Page) => page.getByRole('button', { name: /^Take/ }).click();
export const pickGame = (page: Page, text: RegExp) =>
  page.getByRole('radio', { name: text }).check();
export const score = (page: Page, side: 'home' | 'away') =>
  page.locator(`[data-slot="${side}-score"]`);

/** The right-hand column on Live (Quick fix, addresses, log) starts folded; open it if it is. */
export async function openSide(page: Page) {
  const rail = page.locator('.live-rail .rail-toggle');
  if (await rail.isVisible()) await rail.click();
}

/** Opens the show menu in the top bar (it is already open before the first rundown) and picks "New". */
export async function newRundown(
  page: Page,
  which: 'template' | 'blank',
  how: 'click' | 'tap' = 'click',
) {
  const name = which === 'template' ? 'New from the show template' : 'New blank rundown';
  const choice = page.getByRole('button', { name });
  if (!(await choice.isVisible())) await page.getByTestId('show-menu')[how]();
  await choice[how]();
}

/** Types the first text piece of the selected item (the name of a lower third) through its piece button. */
export async function typeFirstPiece(page: Page, text: string) {
  await page.getByTestId('fix-name').click();
  await page.getByTestId('menu-text-name').fill(text);
}
