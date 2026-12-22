// Refreshes docs/phase-5-screenshots from the stills the browser tests take, so the docs show what
// the templates look like now. Run the tests first (see docs/screenshots.md), then:
//
//   npm run docs:shots
//
// The list below says which test case each picture is. A missing still fails the run, and nothing
// is written unless every one is there, so the folder is never half old and half new.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const FROM = 'test-results/shots';
const TO = 'docs/phase-5-screenshots';

/** The case that shows each template best. Each is drawn in both themes. */
const CASES: Record<string, string> = {
  'around-the-conference': 'four-games',
  'corner-bug': 'logo-and-label',
  'final-score': 'full',
  'full-screen-text': 'quote-player',
  'head-to-head': 'basketball-season',
  'lower-third-name': 'name-and-title',
  'lower-third-topic': 'with-team-and-label',
  'matchup-preview': 'full',
  'player-card': 'basketball-season',
  standings: 'eight-rows',
  'stat-leaders': 'team-with-headshots',
  'upcoming-schedule': 'six-games',
};
const ON_COURT = ['final-score', 'full-screen-text', 'standings', 'stat-leaders'];
const MID_MOVE = [
  'corner-bug',
  'final-score',
  'lower-third-name',
  'player-card',
  'standings',
  'stat-leaders',
];

/** The picture's name in docs, and the still it comes from. */
const wanted: [name: string, still: string][] = [
  ...Object.entries(CASES).flatMap(([template, id]): [string, string][] => [
    [`${template}-extra-point`, `${template}-${id}@extra-point`],
    [`${template}-studio-gray`, `${template}-${id}`],
  ]),
  ...ON_COURT.map((t): [string, string] => [
    `background-${t}-extra-point`,
    `${t}-on-court@extra-point`,
  ]),
  ['background-between-graphics-tech-wipe', 'motion-court-tech-wipe-between'],
  ...MID_MOVE.map((t): [string, string] => [
    `motion-${t}-tech-wipe-mid`,
    `motion-${t}-tech-wipe-mid`,
  ]),
  ['rundown-motion-chip', 'site-motion-play'],
];

const missing = wanted.filter(([, still]) => !existsSync(path.join(FROM, `${still}.png`)));
if (missing.length > 0) {
  console.error(`No still for: ${missing.map(([, still]) => still).join(', ')}`);
  console.error('Run the browser tests first. See docs/screenshots.md.');
  process.exit(1);
}

// The browser turns each PNG into a smaller JPEG, so no image library is needed.
const executablePath = process.env['PW_CHROMIUM'];
const browser = await chromium.launch(executablePath ? { executablePath } : {});
const page = await browser.newPage();
for (const [name, still] of wanted) {
  const png = readFileSync(path.join(FROM, `${still}.png`));
  await page.setViewportSize({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });
  await page.setContent(
    `<style>body{margin:0}img{display:block}</style><img src="data:image/png;base64,${png.toString('base64')}">`,
  );
  await page.locator('img').evaluate((img: HTMLImageElement) => img.decode());
  writeFileSync(path.join(TO, `${name}.jpg`), await page.screenshot({ type: 'jpeg', quality: 85 }));
}
await browser.close();
console.log(`${wanted.length} pictures written to ${TO}`);
