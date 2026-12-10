import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Manifest,
  RunStatus,
  SeasonData,
  Snapshot,
  countIssues,
  type Issue,
  type Leaders,
  type Player,
  type StatLine,
  type Report,
  type Sport,
  type Standings,
  type Game,
  type TeamRecord,
} from '@extra-point/schema';
import { collect } from '../adapters/espn/collect.ts';
import { collectStats } from '../adapters/espn/stats.ts';
import { ncaaBase } from '../adapters/ncaa/endpoints.ts';
import { fetchNcaaStandings } from '../adapters/ncaa/standings.ts';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import type { Client } from '../adapters/shared/http.ts';
import type { Scope, TeamConfig } from '../shared/config.ts';
import { loadStatsConfig, type StatsConfig } from '../shared/stats-config.ts';
import { readJsonFile, writeJsonFile } from '../shared/files.ts';
import { buildStandings, rankStandings, trimGames } from './build.ts';
import { runCutout, type CutoutFn } from '../season/cutout.ts';
import { checkHeadshots } from './headshot-check.ts';
import { collectGameStats, pickBoxScoreGames } from './gamestats.ts';
import { buildLeaders } from './leaders.ts';
import { validateStandings, validateWeekly } from './validate.ts';
import { fileStamp, scoreboardDates, weekId } from './week.ts';

const MANUAL_DIR = fileURLToPath(new URL('../../config/manual/', import.meta.url));

export interface WeeklyRunOptions {
  client: Client;
  scope: Scope;
  /** The sports to pull, all in one snapshot. Each must be in config/scope.json. */
  sports: readonly (Sport & EspnSport)[];
  dataDir: string;
  now: () => Date;
  /** Hand-kept NCAA school-name aliases. */
  teamConfig?: TeamConfig;
  /** Where ncaa-api is. Defaults to NCAA_API_URL, then the public instance. */
  ncaaBase?: string;
  /** Reads a sport's stats config. Defaults to config/stats/<sport>.json. */
  loadStats?: (sport: Sport) => Promise<StatsConfig | null>;
  /** Makes a cutout from a photo. Tests replace it so they need no Python. */
  cutout?: CutoutFn;
  /** Where config/manual lives, for the photo check. */
  manualDir?: string;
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
  stats: StatLine[];
  leaders: Leaders[];
  guestPlayers: Record<string, Player>;
  /** Null when this sport does not use NCAA standings. */
  ncaaOk: boolean | null;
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
  const espnStandings = buildStandings({
    sport,
    conference: sportScope.conference,
    season,
    records: collected.records,
    asOf: fetchedAt,
    by: sportScope.standingsBy,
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
  const add = (severity: Issue['severity'], code: string, message: string) =>
    issues.push({ severity, code, message, sport, entity: null });

  // NCAA.com standings: a second opinion on the records, and the only table for a sport whose
  // ESPN team pages carry no conference record. A failure here never stops the run.
  let standings = espnStandings;
  if (standings && sportScope.standingsBy === 'overall') {
    notes.push(
      'ESPN has no conference records for this sport, so standings are ordered by overall record',
    );
  }
  let ncaaOk: boolean | null = null;
  if (sportScope.ncaa) {
    try {
      const ncaa = await fetchNcaaStandings(client, {
        base: options.ncaaBase ?? ncaaBase(),
        path: sportScope.ncaa.path,
        conference: sportScope.ncaa.conference,
        teams: Object.values(season.teams),
        aliases: options.teamConfig?.ncaaNames,
      });
      ncaaOk = true;
      if (ncaa.unmatched.length > 0) {
        add(
          'warning',
          'ncaa_unmatched',
          `NCAA.com names ${ncaa.unmatched.map((n) => `"${n}"`).join(', ')}, which match no team. Add each to ncaaNames in config/teams.json`,
        );
      }
      if (ncaa.skipped > 0)
        add(
          'warning',
          'ncaa_rows_skipped',
          `${ncaa.skipped} NCAA standings rows could not be read`,
        );

      // Compare with ESPN's own numbers, team by team.
      const espnBy = new Map(collected.records.map((r) => [r.teamId, r]));
      const disagree: string[] = [];
      for (const row of ncaa.rows) {
        const espn = espnBy.get(row.teamId);
        const same = (a: { wins: number; losses: number }, b: { wins: number; losses: number }) =>
          a.wins === b.wins && a.losses === b.losses;
        if (espn && !same(espn.overall, row.overall)) {
          const name = season.teams[row.teamId]?.school ?? row.teamId;
          disagree.push(
            `${name} ${espn.overall.wins}-${espn.overall.losses} on ESPN, ${row.overall.wins}-${row.overall.losses} on NCAA.com`,
          );
        }
      }
      if (disagree.length > 0) {
        const shown = disagree.slice(0, 5).join('; ');
        const more = disagree.length > 5 ? `; and ${disagree.length - 5} more` : '';
        add(
          'warning',
          'standings_disagree',
          `ESPN and NCAA.com disagree on overall records: ${shown}${more}. One of them is behind`,
        );
      }

      if (!espnStandings && ncaa.rows.length > 0) {
        standings = rankStandings({
          sport,
          conference: sportScope.conference,
          rows: ncaa.rows,
          asOf: fetchedAt,
          source: 'ncaa',
        });
        notes.push('conference standings come from NCAA.com');
      }
    } catch (error) {
      ncaaOk = false;
      add(
        'warning',
        'ncaa_failed',
        `NCAA.com standings were not available: ${(error as Error).message}`,
      );
    }
  }

  // Whichever source built the table, it has to add up.
  if (standings) {
    issues.push(...validateStandings({ standings, homeTeamId: scope.homeTeamId, season }));
  }

  // Season stats for the home team and the conference, and the leader lists built from them.
  let stats: StatLine[] = [];
  let leaders: Leaders[] = [];
  const statsConfig = await (options.loadStats ?? loadStatsConfig)(sport);
  if (statsConfig && sportScope.statCategories.length > 0) {
    // Everyone with a roster: the conference, and the rest of WKU's schedule when the sport's
    // `rosterTeams` setting asks for it (a roster only exists for those teams).
    const inConference = (teamId: string) =>
      season.teams[teamId]?.conference === sportScope.conference;
    const members = Object.values(season.players).filter(
      (p) => p.sport === sport && (sportScope.rosterTeams === 'schedule' || inConference(p.teamId)),
    );
    const result = await collectStats(client, {
      sport,
      season: scope.season,
      players: members,
      config: statsConfig,
      fetchedAt,
    });
    stats = result.lines;
    if (result.warnings.length > 0) {
      const first = result.warnings[0] ?? '';
      add(
        'warning',
        'stats_incomplete',
        `Season stats failed for ${result.warnings.length} of ${members.length} players. First: ${first}`,
      );
    }
    const built = buildLeaders({
      sport,
      config: statsConfig,
      categories: sportScope.statCategories,
      lines: stats,
      players: season.players,
      homeTeamId: scope.homeTeamId,
      inConference,
      asOf: fetchedAt,
    });
    leaders = built.leaders;
    for (const category of built.unknown) {
      add(
        'warning',
        'leader_unknown',
        `config/scope.json asks for the leader list "${category}", which config/stats/${sport}.json does not define`,
      );
    }
    notes.push(
      `season stats for ${stats.length} players, ${leaders.length} leader lists` +
        (result.noStats > 0 ? `, ${result.noStats} players have not played` : ''),
    );
  }

  // One game's stats for any player, from box scores: WKU's latest games and each conference
  // team's latest. After the leader lists, which are built from season lines only.
  let guestPlayers: Record<string, Player> = {};
  if (
    statsConfig &&
    sportScope.gameStatsGames > 0 &&
    Object.keys(statsConfig.gameStats).length > 0
  ) {
    const school = (id: string) => season.teams[id]?.school ?? id;
    const conferenceTeamIds = new Set(
      Object.values(season.teams)
        .filter((t) => t.conference === sportScope.conference && t.sourceIds[sport])
        .map((t) => t.id),
    );
    const gameIds = pickBoxScoreGames({
      games,
      homeTeamId: scope.homeTeamId,
      conferenceTeamIds,
      count: sportScope.gameStatsGames,
    });
    const result = await collectGameStats(client, {
      sport,
      season: scope.season,
      gameIds,
      games,
      eventIds: collected.eventIds,
      crosswalk,
      config: statsConfig,
      knownPlayers: season.players,
      teamName: school,
      fetchedAt,
    });
    stats = [...stats, ...result.lines];
    guestPlayers = result.guests;
    for (const problem of result.problems) {
      issues.push({
        severity: 'warning',
        code: problem.code,
        message: problem.message,
        sport,
        entity: problem.entity,
      });
    }
    notes.push(
      `game stats from ${result.read} of ${gameIds.length} box scores, ${result.lines.length} player lines, ${Object.keys(result.guests).length} players not on a loaded roster`,
    );
  }

  return {
    games,
    records: collected.records,
    standings,
    stats,
    leaders,
    guestPlayers,
    ncaaOk,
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
    let season = SeasonData.parse(raw);

    // Has ESPN posted a photo for a WKU player who had none? Once a week, and never a failure.
    const issues: Issue[] = [];
    const notes: string[] = [];
    try {
      const check = await checkHeadshots({
        client: options.client,
        cutout: options.cutout ?? runCutout,
        scope,
        sports,
        season,
        dataDir,
        week,
        manualDir: options.manualDir ?? MANUAL_DIR,
      });
      season = check.season;
      if (check.changed) await writeJsonFile(path.join(dataDir, seasonPath), season);
      notes.push(...check.notes);
      for (const message of check.warnings) {
        issues.push({
          severity: 'warning',
          code: 'headshot_check',
          message,
          sport: null,
          entity: null,
        });
      }
    } catch (error) {
      issues.push({
        severity: 'warning',
        code: 'headshot_check',
        message: `The headshot check failed: ${(error as Error).message}`,
        sport: null,
        entity: null,
      });
    }

    const games: Record<string, Game> = {};
    const records: TeamRecord[] = [];
    const standings: Standings[] = [];
    const stats: StatLine[] = [];
    const leaders: Leaders[] = [];
    const guestPlayers: Record<string, Player> = {};
    const ncaaResults: boolean[] = [];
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
      stats.push(...pulled.stats);
      leaders.push(...pulled.leaders);
      Object.assign(guestPlayers, pulled.guestPlayers);
      if (pulled.ncaaOk !== null) ncaaResults.push(pulled.ncaaOk);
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
        sources: [
          { name: 'espn', ok: true },
          ...(ncaaResults.length > 0 ? [{ name: 'ncaa', ok: ncaaResults.every(Boolean) }] : []),
        ],
        errors: counts.errors,
        warnings: counts.warnings,
      },
      games,
      records,
      standings,
      stats,
      leaders,
      guestPlayers,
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
