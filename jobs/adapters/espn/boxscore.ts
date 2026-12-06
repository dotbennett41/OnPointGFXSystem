import type { Player, Sport, StatLine } from '@extra-point/schema';
import type { StatsConfig } from '../../shared/stats-config.ts';
import type { Client } from '../shared/http.ts';
import { parseOrThrow } from './collect.ts';
import { boxScoreUrl, type EspnSport } from './endpoints.ts';
import { EspnBoxAthleteRow, EspnBoxScore } from './types.ts';

// Basketball's box score has one group with no name.
const UNNAMED_GROUP = 'stats';
const DECIMALS = { int: 0, dec1: 1, dec2: 2, pct1: 1 } as const;

export interface BoxScoreResult {
  /** One line per player who played, in our keys. A key the player has no row for is null. */
  lines: StatLine[];
  /** Players the season data does not have: a non-conference opponent's roster is never loaded. */
  guests: Record<string, Player>;
  /** Listed on the roster sheet but did not play. Not a problem. */
  didNotPlay: number;
  warnings: string[];
}

export async function fetchBoxScore(
  client: Client,
  sport: EspnSport,
  eventId: string,
): Promise<unknown> {
  return client.getJson(boxScoreUrl(sport, eventId));
}

// One cell of a box score row. "--" and "" mean ESPN has no value.
function readCell(
  text: string | undefined,
  format: StatsConfig['gameStats'][string]['format'],
): number | string | null {
  const value = text?.trim();
  if (!value || value === '--') return null;
  if (format === 'text') return value;
  const number = Number(value);
  if (Number.isNaN(number)) return null;
  const places = DECIMALS[format];
  const scale = 10 ** places;
  return Math.round(number * scale) / scale;
}

function guestPlayer(
  row: EspnBoxAthleteRow,
  teamId: string,
  sport: Sport,
  season: string,
  fetchedAt: string,
): Player {
  const athlete = row.athlete;
  const [first = '', ...rest] = athlete.displayName.trim().split(/\s+/);
  return {
    id: `${teamId}-${sport}-${athlete.id}`,
    teamId,
    sport,
    season,
    // Basketball's box score gives only the display name, so it is split at the first space.
    firstName: athlete.firstName?.trim() || first || athlete.displayName,
    lastName: athlete.lastName?.trim() || rest.join(' ') || athlete.displayName,
    displayName: athlete.displayName,
    jersey: athlete.jersey ?? null,
    // Football's box score has no position. Nothing is guessed from the categories.
    position: athlete.position?.abbreviation ?? null,
    classYear: null,
    hometown: null,
    height: null,
    headshot: { cutout: null, original: null, source: null },
    prov: { source: 'espn', fetchedAt },
  };
}

// Turns one game's box score into stat lines for every player who played. Players are matched to
// the season data by our player id (team id, sport and ESPN athlete id); anyone else becomes a
// guest. A team whose ESPN id is not in the crosswalk is skipped with a warning.
export function mapBoxScore(
  raw: unknown,
  options: {
    sport: Sport;
    season: string;
    gameId: string;
    /** ESPN team id to our team id, for this sport. */
    crosswalk: Readonly<Record<string, string>>;
    config: StatsConfig;
    knownPlayers: Readonly<Record<string, Player>>;
    fetchedAt: string;
  },
  endpoint: string,
): BoxScoreResult {
  const parsed = parseOrThrow(EspnBoxScore, raw, endpoint);
  const result: BoxScoreResult = { lines: [], guests: {}, didNotPlay: 0, warnings: [] };
  const { sport, config } = options;
  const prov = { source: 'espn', fetchedAt: options.fetchedAt };

  // "group.LABEL" to our key, so a column is found by where ESPN prints it.
  const keyFor = new Map(Object.entries(config.gameStats).map(([key, def]) => [def.from, key]));

  for (const team of parsed.boxscore.players ?? []) {
    const teamId = options.crosswalk[team.team.id];
    if (!teamId) {
      result.warnings.push(
        `Box score ${options.gameId}: ${team.team.displayName ?? team.team.id} (ESPN ${team.team.id}) is not in the season data, so its players were left out`,
      );
      continue;
    }
    // One line per player, filled in group by group (a quarterback is in passing and rushing).
    const byPlayer = new Map<
      string,
      { row: EspnBoxAthleteRow; stats: Record<string, number | string | null> }
    >();
    for (const group of team.statistics) {
      const groupName = group.name ?? UNNAMED_GROUP;
      for (const item of group.athletes) {
        const row = EspnBoxAthleteRow.safeParse(item);
        if (!row.success) {
          result.warnings.push(
            `Box score ${options.gameId}: a player row was not readable and was skipped`,
          );
          continue;
        }
        // Football groups end with a team row ("Team", id -109170): not a person.
        if (row.data.athlete.id.startsWith('-')) continue;
        if (row.data.didNotPlay || !row.data.stats || row.data.stats.length === 0) {
          result.didNotPlay++;
          continue;
        }
        const id = `${teamId}-${sport}-${row.data.athlete.id}`;
        const entry = byPlayer.get(id) ?? { row: row.data, stats: {} };
        group.labels.forEach((label, i) => {
          const key = keyFor.get(`${groupName}.${label}`);
          const def = key ? config.gameStats[key] : undefined;
          if (key && def) entry.stats[key] = readCell(row.data.stats?.[i], def.format);
        });
        byPlayer.set(id, entry);
      }
    }
    for (const [id, entry] of byPlayer) {
      // Every key has a value, null when the player has no row for it (no carries is not 0 here).
      const stats: Record<string, number | string | null> = {};
      for (const key of Object.keys(config.gameStats)) stats[key] = entry.stats[key] ?? null;
      result.lines.push({
        subject: { kind: 'player', id },
        sport,
        scope: 'game',
        gameId: options.gameId,
        stats,
        prov,
      });
      if (!options.knownPlayers[id]) {
        result.guests[id] = guestPlayer(
          entry.row,
          teamId,
          sport,
          options.season,
          options.fetchedAt,
        );
      }
    }
  }
  return result;
}
