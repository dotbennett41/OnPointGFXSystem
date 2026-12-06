import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Issue, Player, Sport, Team } from '@extra-point/schema';
import { toCsv } from '../adapters/manualcsv/csv.ts';
import type { TeamConfig } from '../shared/config.ts';

// The crosswalk ties each ESPN team id to our own stable team id, and a wrong tie puts one
// school's games, players or colors on another. Season setup writes it out as a table a person
// can read, and a person confirms each entry by adding its "confirm as" key to `confirmed` in
// config/teams.json.
export interface CrosswalkRow {
  sport: string;
  id: string;
  school: string;
  conference: string;
  espnId: string;
  confirmAs: string;
  confirmed: boolean;
}

export function crosswalkRows(
  teams: Readonly<Record<string, Team>>,
  config: TeamConfig,
): CrosswalkRow[] {
  const pinned = new Set(Object.keys(config.pins));
  const confirmed = new Set(config.confirmed);
  const rows: CrosswalkRow[] = [];
  for (const team of Object.values(teams)) {
    for (const [sport, ids] of Object.entries(team.sourceIds)) {
      if (!ids?.espn) continue;
      const key = `${sport}:${ids.espn}`;
      rows.push({
        sport,
        id: team.id,
        school: team.school,
        conference: team.conference ?? '',
        espnId: ids.espn,
        confirmAs: key,
        confirmed: confirmed.has(key) || pinned.has(key),
      });
    }
  }
  return rows.sort((a, b) => a.sport.localeCompare(b.sport) || a.school.localeCompare(b.school));
}

export const crosswalkCsv = (rows: readonly CrosswalkRow[]): string =>
  toCsv([
    ['sport', 'our id', 'school', 'conference', 'ESPN id', 'confirm as', 'confirmed'],
    ...rows.map((r) => [
      r.sport,
      r.id,
      r.school,
      r.conference,
      r.espnId,
      r.confirmAs,
      r.confirmed ? 'yes' : 'no',
    ]),
  ]);

export function writeCrosswalk(
  dataDir: string,
  season: string,
  rows: readonly CrosswalkRow[],
): Promise<void> {
  return writeFile(path.join(dataDir, 'season', `${season}-crosswalk.csv`), crosswalkCsv(rows));
}

// What the season report says about the crosswalk for one sport's run.
export function crosswalkReport(options: {
  sport: Sport;
  rows: readonly CrosswalkRow[];
  config: TeamConfig;
  season: string;
}): { notes: string[]; issues: Omit<Issue, 'sport'>[] } {
  const { sport } = options;
  const here = options.rows.filter((r) => r.sport === sport);
  const open = here.filter((r) => !r.confirmed);
  const issues: Omit<Issue, 'sport'>[] = [];

  // Two of our ids for one ESPN team, or one id with two ESPN ids in one sport, is a wrong tie.
  const byEspn = new Map<string, string[]>();
  for (const row of here) byEspn.set(row.espnId, [...(byEspn.get(row.espnId) ?? []), row.id]);
  for (const [espnId, ids] of byEspn) {
    if (ids.length > 1) {
      issues.push({
        severity: 'warning',
        code: 'crosswalk_duplicate',
        message: `ESPN team ${espnId} is tied to more than one of our teams (${ids.join(', ')}) in ${sport}`,
        entity: null,
      });
    }
  }

  // A confirmed key that matches no team is a typo, or a team that left the data.
  const known = new Set(options.rows.map((r) => r.confirmAs));
  for (const key of options.config.confirmed) {
    if (key.startsWith(`${sport}:`) && !known.has(key)) {
      issues.push({
        severity: 'warning',
        code: 'crosswalk_unknown_confirmed',
        message: `config/teams.json confirms "${key}", which is not a team in the season data`,
        entity: null,
      });
    }
  }

  const notes = [
    open.length === 0
      ? `Crosswalk: all ${here.length} teams are confirmed`
      : `Crosswalk: ${here.length - open.length} of ${here.length} teams confirmed. To confirm the rest, check season/${options.season}-crosswalk.csv and add the "confirm as" keys to "confirmed" in config/teams.json`,
  ];
  return { notes, issues };
}

// The headshot gap list: WKU players (or, when the sport asks for them, every conference
// player) with no cutout. One issue per sport lists the names, so a sport with no photo
// source at all is one line and not a hundred.
export function headshotGaps(options: {
  sport: Sport;
  players: readonly Player[];
  schoolOf: (teamId: string) => string;
  homeTeamId: string;
}): { note: string; issue: Omit<Issue, 'sport'> | null } {
  const missing = options.players.filter((p) => !p.headshot.cutout);
  const have = options.players.length - missing.length;
  const note = `Headshots: ${have} of ${options.players.length} players have one`;
  if (missing.length === 0) return { note, issue: null };
  const names = missing.map((p) => `${p.displayName}${p.jersey ? ` (#${p.jersey})` : ''}`);
  const shown = names.slice(0, 40).join(', ');
  const more = names.length > 40 ? `, and ${names.length - 40} more` : '';
  const home = options.players.every((p) => p.teamId === options.homeTeamId);
  return {
    note,
    issue: {
      severity: 'warning',
      code: 'headshots_missing',
      message: `${missing.length} of ${options.players.length} ${home ? options.schoolOf(options.homeTeamId) : 'conference'} players have no headshot: ${shown}${more}`,
      entity: `teams.${options.homeTeamId}`,
    },
  };
}
