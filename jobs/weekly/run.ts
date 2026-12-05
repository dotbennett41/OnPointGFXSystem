import path from 'node:path';
import {
  Manifest,
  RunStatus,
  SeasonData,
  Snapshot,
  countIssues,
  type Issue,
  type Report,
  type Sport,
  type Standings,
  type Game,
  type TeamRecord,
} from '@extra-point/schema';
import { collect } from '../adapters/espn/collect.ts';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import type { Client } from '../adapters/shared/http.ts';
import type { Scope } from '../shared/config.ts';
import { readJsonFile, writeJsonFile } from '../shared/files.ts';
import { buildStandings, trimGames } from './build.ts';
import { validateWeekly } from './validate.ts';
import { fileStamp, scoreboardDates, weekId } from './week.ts';

export interface WeeklyRunOptions {
  client: Client;
  scope: Scope;
  /** The sports to pull, all in one snapshot. Each must be in config/scope.json. */
  sports: readonly (Sport & EspnSport)[];
  dataDir: string;
  now: () => Date;
}

export interface WeeklyRunResult {
  status: RunStatus;
  report: Report | null;
}

/** The sports the Friday pull covers: every sport in config/scope.json not marked out of season. */
export function sportsInSeason(scope: Scope): (Sport & EspnSport)[] {
  return (Object.entries(scope.sports) as [Sport & EspnSport, Scope['sports'][Sport]][])
    .filter(([, s]) => s && s.inSeason)
    .map(([sport]) => sport);
}

interface SportPull {
  games: Record<string, Game>;
  records: TeamRecord[];
  standings: Standings | null;
  issues: Issue[];
  notes: string[];
}

// One sport's part of the snapshot. Throws if the sport cannot be pulled at all.
async function pullSport(
  options: WeeklyRunOptions,
  season: SeasonData,
  sport: Sport & EspnSport,
  now: Date,
): Promise<SportPull> {
  const { client, scope } = options;
  const sportScope = scope.sports[sport];
  if (!sportScope) throw new Error(`Sport ${sport} is not in config/scope.json`);

  const crosswalk: Record<string, string> = {};
  for (const team of Object.values(season.teams)) {
    const espnId = team.sourceIds[sport]?.espn;
    if (espnId) crosswalk[espnId] = team.id;
  }
  if (crosswalk[sportScope.homeEspnId] !== scope.homeTeamId) {
    throw new Error(
      `Season data does not map ESPN ${sportScope.homeEspnId} to ${scope.homeTeamId}. Run season setup for ${sportScope.label}.`,
    );
  }

  const fetchedAt = now.toISOString();
  const collected = await collect(client, {
    sport,
    homeEspnId: sportScope.homeEspnId,
    crosswalk,
    conferenceGroupId: sportScope.conferenceGroupId,
    scoreboardDates: scoreboardDates(now, scope.scoreboardDaysBack, scope.timezone),
    fetchedAt,
    hasTies: sportScope.hasTies,
  });

  const games = trimGames(
    collected.games,
    scope.homeTeamId,
    sportScope.pastGames,
    sportScope.upcomingGames,
  );
  const standings = buildStandings({
    sport,
    conference: sportScope.conference,
    season,
    records: collected.records,
    asOf: fetchedAt,
  });
  const { issues, notes } = validateWeekly({
    sport,
    homeTeamId: scope.homeTeamId,
    season,
    crosswalk,
    games,
    records: collected.records,
    unmapped: collected.unmapped,
    collectWarnings: collected.warnings,
    now,
  });
  return {
    games,
    records: collected.records,
    standings,
    issues,
    notes: notes.map((note) => `${sportScope.label}: ${note}`),
  };
}

// The Friday pull. Writes one snapshot covering every sport in season and points
// data/latest.json at it. If any sport cannot be pulled, nothing is published: data/latest.json
// is left alone, so the app keeps the previous week, and data/last-run.json says which sport
// failed and why. Never throws: the result says whether the run worked.
export async function runWeekly(options: WeeklyRunOptions): Promise<WeeklyRunResult> {
  const { scope, sports, dataDir } = options;
  const now = options.now();
  const ranAt = now.toISOString();
  const week = weekId(now, scope.timezone);
  const failed = async (message: string): Promise<WeeklyRunResult> => {
    const status = RunStatus.parse({ ranAt, ok: false, week, errors: 1, warnings: 0, message });
    await writeJsonFile(path.join(dataDir, 'last-run.json'), status);
    return { status, report: null };
  };

  try {
    if (sports.length === 0) return failed('No sport is in season in config/scope.json');

    const seasonPath = `season/${scope.season}.json`;
    const raw = await readJsonFile(path.join(dataDir, seasonPath));
    if (!raw) return failed(`No season data at ${seasonPath}. Run season setup first.`);
    const season = SeasonData.parse(raw);

    const games: Record<string, Game> = {};
    const records: TeamRecord[] = [];
    const standings: Standings[] = [];
    const issues: Issue[] = [];
    const notes: string[] = [];
    for (const sport of sports) {
      let pulled: SportPull;
      try {
        pulled = await pullSport(options, season, sport, now);
      } catch (error) {
        const label = scope.sports[sport]?.label ?? sport;
        return failed(`${label} failed: ${(error as Error).message}`.slice(0, 500));
      }
      Object.assign(games, pulled.games);
      records.push(...pulled.records);
      if (pulled.standings) standings.push(pulled.standings);
      issues.push(...pulled.issues);
      notes.push(...pulled.notes);
    }
    const counts = countIssues(issues);

    const snapshot = Snapshot.parse({
      meta: {
        schemaVersion: 1,
        week,
        generatedAt: ranAt,
        homeTeamId: scope.homeTeamId,
        seasonDataVersion: season.meta.version,
        sources: [{ name: 'espn', ok: true }],
        errors: counts.errors,
        warnings: counts.warnings,
      },
      games,
      records,
      standings,
      stats: [],
      leaders: [],
    });
    const report: Report = {
      kind: 'weekly',
      generatedAt: ranAt,
      week,
      season: scope.season,
      issues,
      notes,
    };

    const base = `snapshots/${week}-${fileStamp(now)}`;
    await writeJsonFile(path.join(dataDir, `${base}.json`), snapshot);
    await writeJsonFile(path.join(dataDir, `${base}.report.json`), report);
    // The pointer moves last, so a half-written run never becomes the latest.
    await writeJsonFile(
      path.join(dataDir, 'latest.json'),
      Manifest.parse({
        schemaVersion: 1,
        generatedAt: ranAt,
        week,
        snapshot: `${base}.json`,
        report: `${base}.report.json`,
        seasonData: seasonPath,
        errors: counts.errors,
        warnings: counts.warnings,
      }),
    );
    const status = RunStatus.parse({
      ranAt,
      ok: true,
      week,
      errors: counts.errors,
      warnings: counts.warnings,
      message:
        counts.errors > 0
          ? `Published ${week} with ${counts.errors} errors to fix before air`
          : `Published ${week}`,
    });
    await writeJsonFile(path.join(dataDir, 'last-run.json'), status);
    return { status, report };
  } catch (error) {
    return failed(`Weekly pull failed: ${(error as Error).message}`.slice(0, 500));
  }
}
