// Records raw ESPN responses into fixtures/espn/. Run by hand, never by tests or CI:
//   NODE_USE_ENV_PROXY=1 node jobs/adapters/espn/record.ts
// (NODE_USE_ENV_PROXY is only needed behind a proxy.) Review the diff before committing.
// When ESPN changes shape, record again, fix the adapter, and keep the old files as regression tests.
import { mkdir, writeFile } from 'node:fs/promises';
import { buildUserAgent, createClient } from '../shared/http.ts';
import {
  athleteStatsUrl,
  boxScoreUrl,
  espnSeasonYear,
  groupTeamsUrl,
  rosterUrl,
  scheduleUrl,
  scoreboardUrl,
  standingsUrl,
  teamUrl,
  type EspnSport,
} from './endpoints.ts';
import { RECORDING_PLANS, type RecordingPlan } from './recording-plans.ts';

const OUT = new URL('../../../fixtures/espn/', import.meta.url);
const client = createClient({
  userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
  cacheDir: null,
});

// What to record per sport is in recording-plans.ts. Recording a sport rewrites only that
// sport's files. Pass the sport to record just one:
//   node jobs/adapters/espn/record.ts wbb
const only = process.argv[2];
const plans = Object.entries(RECORDING_PLANS) as [EspnSport, RecordingPlan][];
if (only && !plans.some(([sport]) => sport === only)) {
  throw new Error(`No recording plan for "${only}"`);
}

interface Scoreboard {
  events?: { competitions: { competitors: { team: { id: string } }[] }[] }[];
}

const files: [string, string][] = [];
for (const [sport, plan] of plans) {
  if (only && only !== sport) continue;
  const scoreboard = scoreboardUrl(sport, plan.day, plan.groupId);
  // With no teams named, take two opponents from the recorded scoreboard day.
  let others = plan.others;
  if (!others) {
    const day = (await client.getJson(scoreboard)) as Scoreboard;
    const ids = (day.events ?? []).flatMap((e) =>
      (e.competitions[0]?.competitors ?? []).map((c) => c.team.id),
    );
    others = [...new Set(ids)].filter((id) => id !== plan.home).slice(0, 2);
    console.log(`${sport}: recording teams ${others.join(', ')} from the scoreboard day`);
  }
  for (const id of [plan.home, ...others]) {
    files.push([`${sport}-team-${id}.json`, teamUrl(sport, id)]);
  }
  files.push(
    [`${sport}-schedule-${plan.home}.json`, scheduleUrl(sport, plan.home)],
    [`${sport}-roster-${plan.home}.json`, rosterUrl(sport, plan.home)],
    [`${sport}-scoreboard-${plan.day}-g${plan.groupId}.json`, scoreboard],
  );
  if (plan.standings) {
    files.push([`${sport}-standings-g${plan.groupId}.json`, standingsUrl(sport, plan.groupId)]);
  }
  for (const id of plan.statAthletes ?? []) {
    files.push([
      `${sport}-athlete-stats-${id}.json`,
      athleteStatsUrl(sport, espnSeasonYear(sport, '2026-27'), id),
    ]);
  }
  for (const id of plan.boxScores ?? []) {
    files.push([`${sport}-boxscore-${id}.json`, boxScoreUrl(sport, id)]);
  }
  for (const year of plan.memberYears) {
    files.push([
      `${sport}-members-g${plan.groupId}-${year}.json`,
      groupTeamsUrl(sport, year, plan.groupId),
    ]);
  }
}

await mkdir(OUT, { recursive: true });
for (const [name, url] of files) {
  let data = await client.getJson(url);
  if (name.includes('-boxscore-')) {
    const { boxscore, header } = data as { boxscore: unknown; header: unknown };
    data = { boxscore, header };
  }
  await writeFile(new URL(name, OUT), `${JSON.stringify(data, null, 1)}\n`);
  console.log(`recorded ${name}`);
}
console.log(
  `Recorded ${new Date().toISOString()}. Update fixtures/espn/README.md if the date changed.`,
);
