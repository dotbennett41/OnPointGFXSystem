// Records raw ESPN responses into fixtures/espn/. Run by hand, never by tests or CI:
//   NODE_USE_ENV_PROXY=1 node jobs/adapters/espn/record.ts
// (NODE_USE_ENV_PROXY is only needed behind a proxy.) Review the diff before committing.
// When ESPN changes shape, record again, fix the adapter, and keep the old files as regression tests.
import { mkdir, writeFile } from 'node:fs/promises';
import { buildUserAgent, createClient } from '../shared/http.ts';
import {
  rosterUrl,
  scheduleUrl,
  scoreboardUrl,
  standingsUrl,
  teamUrl,
  type EspnSport,
} from './endpoints.ts';

const OUT = new URL('../../../fixtures/espn/', import.meta.url);
const client = createClient({
  userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
  cacheDir: null,
});

// What to record per sport: WKU, two other teams that appear on the recorded conference
// scoreboard day, the WKU schedule and roster, the standings and that one scoreboard day.
// Pick a day with a final WKU game on it, so the fixture exercises a finished game.
// Recording a sport rewrites only that sport's files. Pass the sport to record just one:
//   node jobs/adapters/espn/record.ts wbb
interface Plan {
  groupId: string;
  home: string;
  others: string[];
  day: string;
}
const PLANS: Partial<Record<EspnSport, Plan>> = {
  mbb: { groupId: '11', home: '98', others: ['242', '2534'], day: '20261204' },
  wbb: { groupId: '11', home: '98', others: ['2097', '55'], day: '20261202' },
};

const only = process.argv[2];
if (only && !(only in PLANS)) throw new Error(`No recording plan for "${only}"`);
const files: [string, string][] = [];
for (const [sport, plan] of Object.entries(PLANS) as [EspnSport, Plan][]) {
  if (only && only !== sport) continue;
  for (const id of [plan.home, ...plan.others]) {
    files.push([`${sport}-team-${id}.json`, teamUrl(sport, id)]);
  }
  files.push(
    [`${sport}-schedule-${plan.home}.json`, scheduleUrl(sport, plan.home)],
    [`${sport}-roster-${plan.home}.json`, rosterUrl(sport, plan.home)],
    [`${sport}-standings-g${plan.groupId}.json`, standingsUrl(sport, plan.groupId)],
    [
      `${sport}-scoreboard-${plan.day}-g${plan.groupId}.json`,
      scoreboardUrl(sport, plan.day, plan.groupId),
    ],
  );
}

await mkdir(OUT, { recursive: true });
for (const [name, url] of files) {
  const data = await client.getJson(url);
  await writeFile(new URL(name, OUT), `${JSON.stringify(data, null, 1)}\n`);
  console.log(`recorded ${name}`);
}
console.log(
  `Recorded ${new Date().toISOString()}. Update fixtures/espn/README.md if the date changed.`,
);
