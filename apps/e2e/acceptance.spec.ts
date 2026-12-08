import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { type Bridge } from '../bridge/src/server.ts';
import { Contexts, connected, openSide, score, startTestBridge, take } from './harness.ts';

// Phase 1's "done when", checked against REAL data. Run by hand after a real weekly pull:
//
//   XP_ACCEPT=1 npx playwright test acceptance
//
// It builds the site from ./data (the data branch checked out, or a local run of the jobs),
// then drives the control page and an OBS-like output through the real bridge:
//   - a real WKU final, from the snapshot, is taken to air over a checkerboard
//   - the numbers on screen are the numbers in the snapshot
//   - an output reload brings back what is on air
//   - with the server stopped, both pages still open and show the real data
// Skipped unless XP_ACCEPT=1, because it needs real data and a recent weekly pull.

const DATA = path.resolve('data');
const SITE = path.resolve('dist/acceptance');
const pages = new Contexts();
let bridge: Bridge;
let origin: string;

test.skip(process.env['XP_ACCEPT'] !== '1', 'Set XP_ACCEPT=1 to run against real data');

interface Game {
  id: string;
  date: string;
  status: string;
  homeTeamId: string;
  awayTeamId: string;
  score: { home: number; away: number } | null;
}
function realData() {
  const latest = JSON.parse(readFileSync(path.join(DATA, 'latest.json'), 'utf8'));
  const snapshot = JSON.parse(readFileSync(path.join(DATA, latest.snapshot), 'utf8'));
  const season = JSON.parse(readFileSync(path.join(DATA, latest.seasonData), 'utf8'));
  return { latest, snapshot, season, games: Object.values(snapshot.games) as Game[] };
}

test.beforeAll(() => {
  if (!existsSync(path.join(DATA, 'latest.json'))) {
    throw new Error(
      'No real data in ./data. Run the season and weekly jobs, or check out the data branch.',
    );
  }
  execFileSync('node', ['scripts/build-site.ts', '--data', 'data', '--out', 'dist/acceptance'], {
    stdio: 'inherit',
  });
});
test.beforeEach(async () => {
  bridge = await startTestBridge(SITE);
  origin = `http://127.0.0.1:${bridge.port}`;
});
test.afterEach(async () => {
  await pages.closeAll();
  await bridge.close().catch(() => {});
});

/** The radio for a game, found by its row text: "BEL 62 at WKU 74". */
const radioFor = (page: Page, g: Game, abbrev: (id: string) => string) =>
  page.getByRole('radio', {
    name: new RegExp(
      `${abbrev(g.awayTeamId)} ${g.score?.away} at ${abbrev(g.homeTeamId)} ${g.score?.home}`,
    ),
  });

test('a real WKU final goes to air, survives an output reload, and works with the server gone', async ({
  browser,
}) => {
  const { latest, snapshot, season, games } = realData();
  const abbrev = (id: string) => season.teams[id].abbrev as string;
  const wkuFinals = games
    .filter((g) => g.status === 'final' && (g.homeTeamId === 'wku' || g.awayTeamId === 'wku'))
    .sort((a, b) => b.date.localeCompare(a.date));
  expect(wkuFinals.length, 'the snapshot has WKU finals').toBeGreaterThan(0);
  const game = wkuFinals[0] as Game;
  expect(game.score).not.toBeNull();
  const real = game.score ?? { home: -1, away: -1 };

  const out = await pages.openOutput(browser, origin);
  const ctl = await pages.openClassic(browser, origin);
  await connected(ctl.page);

  // It is real data: no demo banner, and the week is the one the job published.
  await expect(ctl.page.getByText('Demo data')).toHaveCount(0);
  await expect(ctl.page.getByText(`week ${latest.week}`)).toBeVisible();
  expect(snapshot.meta.sources.map((s: { name: string }) => s.name)).not.toContain('fixture');

  await radioFor(ctl.page, game, abbrev).check();
  await take(ctl.page);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  // The numbers on screen are the numbers in the snapshot.
  await expect(score(out.page, 'home')).toHaveText(String(real.home));
  await expect(score(out.page, 'away')).toHaveText(String(real.away));
  await expect(out.page.locator('[data-slot="status"]')).toHaveText(/FINAL/);
  await out.page.waitForTimeout(700);
  await out.page.screenshot({ path: 'test-results/shots/acceptance-final-score.png' });
  await ctl.page.screenshot({ path: 'test-results/shots/acceptance-control.png', fullPage: true });

  // An output reload recovers program state, with no entrance animation.
  await out.page.reload();
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  await expect(score(out.page, 'home')).toHaveText(String(real.home));
  await expect(out.page.locator('.xp-t-final-score')).not.toHaveClass(/xp-enter/);

  // Nothing complained: a real game draws with no problems in the log.
  await openSide(ctl.page);
  await expect(ctl.page.getByTestId('log')).toHaveCount(0);

  // Wait for the worker to keep the app and the data, then unplug.
  await expect
    .poll(
      () =>
        ctl.page.evaluate(async () => {
          await navigator.serviceWorker.ready;
          const urls: string[] = [];
          for (const name of await caches.keys())
            for (const r of await (await caches.open(name)).keys())
              urls.push(new URL(r.url).pathname);
          return urls;
        }),
      { timeout: 20_000 },
    )
    .toEqual(expect.arrayContaining(['/control/', '/data/latest.json']));
  await bridge.close();
  await ctl.page.reload();
  await expect(ctl.page.getByText(`week ${latest.week}`)).toBeVisible();
  await expect(radioFor(ctl.page, game, abbrev)).toBeVisible();
  await out.page.reload();
  await expect(out.page.locator('body')).toHaveAttribute('data-ready', 'bridge');
});

test('a game whose team has no logo or color still draws, and says why in the log', async ({
  browser,
}) => {
  const { games, season } = realData();
  const bare = Object.values(
    season.teams as Record<
      string,
      { id: string; logos: { primary: string | null }; abbrev: string }
    >,
  )
    .filter((t) => !t.logos.primary)
    .map((t) => t.id);
  const abbrev = (id: string) => season.teams[id].abbrev as string;
  const game = games
    .filter(
      (g) => g.status === 'final' && (bare.includes(g.homeTeamId) || bare.includes(g.awayTeamId)),
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  test.skip(!game, 'No played game in this snapshot involves a team with no logo');
  if (!game) return;

  const out = await pages.openOutput(browser, origin);
  const ctl = await pages.openClassic(browser, origin);
  await connected(ctl.page);
  await ctl.page.getByLabel('Only WKU games').check();
  await radioFor(ctl.page, game, abbrev).check();
  await take(ctl.page);
  await expect(out.page.locator('.xp-t-final-score')).toBeVisible();
  // The abbreviation stands in for the missing logo.
  await expect(out.page.locator('.fs-mono:not([hidden])').first()).toBeVisible();
  await out.page.waitForTimeout(700);
  await out.page.screenshot({ path: 'test-results/shots/acceptance-missing-logo.png' });
  await openSide(ctl.page);
  await expect(ctl.page.getByTestId('log')).toContainText('no team colors');
});
