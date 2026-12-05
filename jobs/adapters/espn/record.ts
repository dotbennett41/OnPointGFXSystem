// Records raw ESPN responses into fixtures/espn/. Run by hand, never by tests or CI:
//   NODE_USE_ENV_PROXY=1 node jobs/adapters/espn/record.ts
// (NODE_USE_ENV_PROXY is only needed behind a proxy.) Review the diff before committing.
// When ESPN changes shape, record again, fix the adapter, and keep the old files as regression tests.
import { mkdir, writeFile } from 'node:fs/promises';
import { buildUserAgent, createClient } from '../shared/http.ts';
import { rosterUrl, scheduleUrl, scoreboardUrl, standingsUrl, teamUrl } from './endpoints.ts';

const OUT = new URL('../../../fixtures/espn/', import.meta.url);
const client = createClient({
  userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
  cacheDir: null,
});

// WKU, plus two teams from the recorded conference scoreboard day.
const files: [string, string][] = [
  ['mbb-team-98.json', teamUrl('mbb', '98')],
  ['mbb-team-242.json', teamUrl('mbb', '242')],
  ['mbb-team-2534.json', teamUrl('mbb', '2534')],
  ['mbb-schedule-98.json', scheduleUrl('mbb', '98')],
  ['mbb-roster-98.json', rosterUrl('mbb', '98')],
  ['mbb-standings-g11.json', standingsUrl('mbb', '11')],
  ['mbb-scoreboard-20261204-g11.json', scoreboardUrl('mbb', '20261204', '11')],
];

await mkdir(OUT, { recursive: true });
for (const [name, url] of files) {
  const data = await client.getJson(url);
  await writeFile(new URL(name, OUT), `${JSON.stringify(data, null, 1)}\n`);
  console.log(`recorded ${name}`);
}
console.log(
  `Recorded ${new Date().toISOString()}. Update fixtures/espn/README.md if the date changed.`,
);
