// The Friday pull:  node jobs/weekly/run-weekly.ts [--sport mbb] [--data data]
// With no --sport it pulls every sport in season (config/scope.json) into one snapshot.
// Exit code 1 when the pull failed, so GitHub marks the run failed and emails the owners.
import { appendFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Sport } from '@extra-point/schema';
import { buildUserAgent, createClient } from '../adapters/shared/http.ts';
import { loadScope, loadTeamConfig } from '../shared/config.ts';
import { runWeekly, sportsInSeason } from './run.ts';
import { runUrlFromEnv, shouldEmail, summarize } from './summary.ts';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const scope = await loadScope();
const only = arg('sport');
const sports = only ? [Sport.parse(only)] : sportsInSeason(scope);
const dataDir = path.resolve(arg('data') ?? 'data');

const { status, report } = await runWeekly({
  client: createClient({
    userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
    cacheDir: null,
  }),
  scope,
  teamConfig: await loadTeamConfig(),
  sports,
  dataDir,
  now: () => new Date(),
});

const summary = summarize(status, report, runUrlFromEnv(process.env));
console.log(summary);
await mkdir(path.resolve('.cache'), { recursive: true });
await writeFile(path.resolve('.cache', 'summary.txt'), summary);
if (process.env['GITHUB_STEP_SUMMARY']) appendFileSync(process.env['GITHUB_STEP_SUMMARY'], summary);
if (process.env['GITHUB_OUTPUT']) {
  appendFileSync(process.env['GITHUB_OUTPUT'], `notify=${shouldEmail(status, process.env)}\n`);
  appendFileSync(
    process.env['GITHUB_OUTPUT'],
    `subject=${status.ok ? 'Weekly pull needs a look' : 'Weekly pull FAILED'}\n`,
  );
}
process.exitCode = status.ok ? 0 : 1;
