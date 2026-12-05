// Season setup, run by a student when a sport's roster posts:
//   node jobs/season/run-season.ts --sport mbb --season 2026-27 [--data data]
// Safe to rerun. Writes data/season/<season>.json, its report, and logos under data/assets.
import path from 'node:path';
import { Sport } from '@extra-point/schema';
import { buildUserAgent, createClient } from '../adapters/shared/http.ts';
import { loadScope, loadTeamConfig } from '../shared/config.ts';
import { runSeason } from './run.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const scope = await loadScope();
const sport = Sport.parse(arg('sport'));
const season = arg('season') ?? scope.season;
const dataDir = path.resolve(arg('data') ?? 'data');

if (sport !== 'mbb') throw new Error(`Season setup for ${sport} is not built yet`);

const result = await runSeason({
  client: createClient({
    userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
    cacheDir: path.resolve('.cache/http'),
  }),
  scope,
  teamConfig: await loadTeamConfig(),
  sport,
  season,
  dataDir,
  now: () => new Date(),
});

const errors = result.report.issues.filter((i) => i.severity === 'error').length;
console.log(
  `Season ${season} ${sport}: version ${result.data.meta.version}, ${Object.keys(result.data.teams).length} teams, ` +
    `${Object.keys(result.data.players).length} players, ${errors} errors, ` +
    `${result.report.issues.length - errors} warnings`,
);
for (const note of result.report.notes) console.log(`  ${note}`);
for (const issue of result.report.issues.filter((i) => i.severity === 'error')) {
  console.log(`  ERROR ${issue.code}: ${issue.message}`);
}
