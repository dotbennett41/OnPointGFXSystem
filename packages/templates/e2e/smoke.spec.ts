import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { SeasonData, Snapshot } from '@extra-point/schema';
import { buildSmokeCases, type SmokeCase, type SmokeSport } from '../src/smoke.ts';
import { layoutFacts, type LayoutFacts } from './layout-facts.ts';

// A smoke render of every template from the REAL snapshot, so a template that cannot draw this
// week's data shows up before anyone opens the app. Run after a weekly pull:
//
//   npx playwright test --project=smoke
//
// It reads ./data (the data branch checked out, or a local run of the jobs) and config/. Pictures
// go to test-results/smoke/, with smoke-report.json and smoke-report.md beside them. The
// "Smoke render" workflow runs it after every weekly pull and attaches the folder to the run.
//
// What fails the test: a template that throws, data its own schema rejects, or an error in the
// log. What is only reported: a template with nothing to draw (no game this week, no box score
// yet), and layout findings on real data (text that shrank to its smallest, content outside the
// title-safe area), because real names and numbers are not ours to change.

const ROOT = path.resolve('.');
const DATA = path.join(ROOT, 'data');
const OUT = path.join(ROOT, 'test-results', 'smoke');

const hasData = existsSync(path.join(DATA, 'latest.json'));
test.skip(!hasData, 'No real data in ./data');

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));

function load() {
  const latest = read(path.join(DATA, 'latest.json'));
  const scope = read(path.join(ROOT, 'config/scope.json'));
  const sports: SmokeSport[] = Object.entries(
    scope.sports as Record<string, { label: string; inSeason?: boolean }>,
  )
    .filter(([, v]) => v.inSeason !== false)
    .map(([sport, v]) => {
      const file = path.join(ROOT, 'config/stats', `${sport}.json`);
      return {
        sport: sport as SmokeSport['sport'],
        label: v.label,
        config: existsSync(file) ? read(file) : null,
      };
    });
  return {
    // Parsed, so an older snapshot gets the defaults of fields added since (guestPlayers).
    season: SeasonData.parse(read(path.join(DATA, latest.seasonData))),
    snapshot: Snapshot.parse(read(path.join(DATA, latest.snapshot))),
    timezone: scope.timezone as string,
    sports,
  };
}

// Without data the file is only loaded (so every project can be listed and run), never built from.
const loaded = hasData ? load() : null;
const cases = loaded
  ? buildSmokeCases({
      ...loaded,
      assetUrl: (p) => `/data/${p}`,
      showLogo: '/themes/studio-gray/assets/show-logo.svg',
    })
  : [];

interface Row {
  id: string;
  template: string;
  sport: string | null;
  result: 'drawn' | 'skipped' | 'failed';
  note: string;
  layout: string[];
}
const rows: Row[] = [];

test.beforeAll(() => mkdirSync(OUT, { recursive: true }));
test.afterAll(() => {
  const order = { failed: 0, skipped: 1, drawn: 2 };
  rows.sort((a, b) => order[a.result] - order[b.result] || a.id.localeCompare(b.id));
  writeFileSync(path.join(OUT, 'smoke-report.json'), JSON.stringify(rows, null, 2));
  const count = (r: Row['result']) => rows.filter((x) => x.result === r).length;
  const lines = [
    `# Smoke render of the real snapshot`,
    ``,
    `Week ${read(path.join(DATA, 'latest.json')).week}: ${count('drawn')} drawn, ${count('skipped')} skipped (nothing to draw), ${count('failed')} failed.`,
    ``,
    `| Template | Sport | Result | Note |`,
    `| --- | --- | --- | --- |`,
    ...rows.map(
      (r) =>
        `| ${r.template} | ${r.sport ?? ''} | ${r.result} | ${[r.note, ...r.layout].filter(Boolean).join('; ').replace(/\|/g, '/')} |`,
    ),
    ``,
  ];
  writeFileSync(path.join(OUT, 'smoke-report.md'), lines.join('\n'));
});

const LAYOUT_KEYS: Array<[keyof LayoutFacts, string]> = [
  ['overflowFit', 'text at its smallest still did not fit'],
  ['clipped', 'text wider than its box'],
  ['outsideSafe', 'content outside the title-safe area'],
  ['lowContrast', 'text under 4.5 to 1'],
  ['greenish', 'chroma green'],
];

for (const c of cases as SmokeCase[]) {
  test(`${c.template} / ${c.id}`, async ({ page }) => {
    const row: Row = {
      id: c.id,
      template: c.template,
      sport: c.sport,
      result: 'drawn',
      note: '',
      layout: [],
    };
    rows.push(row);

    if (c.kind === 'skip') {
      row.result = 'skipped';
      row.note = c.reason;
      test.skip(true, c.reason);
      return;
    }
    if (c.kind === 'fail') {
      row.result = 'failed';
      row.note = c.reason;
      expect(c.reason, 'the template builder produced data its own schema rejects').toBe('');
      return;
    }

    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((smoke) => (window.__smoke = smoke), {
      id: c.id,
      template: c.template,
      data: c.data,
    });
    await page.goto('/packages/templates/preview/index.html?smoke=1');
    await page.waitForFunction(() => window.__preview?.done === true);
    const result = await page.evaluate(() => window.__preview);
    await page.screenshot({ path: path.join(OUT, `${c.id}.png`) });

    const facts = await layoutFacts(page);
    for (const [key, label] of LAYOUT_KEYS) {
      if (facts[key].length > 0) row.layout.push(`${label}: ${facts[key].slice(0, 2).join(' | ')}`);
    }
    const bad = result.logs.filter((l) => l.startsWith('error'));
    if (result.error || errors.length > 0 || bad.length > 0) {
      row.result = 'failed';
      row.note = [result.error, ...errors, ...bad].filter(Boolean).join(' | ');
    }
    // Warnings (a logo that did not load, a team with no colors) are real findings: kept in the report.
    const warnings = result.logs.filter((l) => l.startsWith('warn'));
    if (warnings.length > 0) row.note = warnings.slice(0, 2).join(' | ');
    expect(result.error, 'the preview threw').toBeNull();
    expect(errors).toEqual([]);
    expect(bad).toEqual([]);
  });
}
