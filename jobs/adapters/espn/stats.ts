import type { Player, Sport, StatLine } from '@extra-point/schema';
import type { StatsConfig } from '../../shared/stats-config.ts';
import { HttpError, type Client } from '../shared/http.ts';
import { parseOrThrow } from './collect.ts';
import { athleteStatsUrl, espnSeasonYear, type EspnSport } from './endpoints.ts';
import { EspnAthleteStats } from './types.ts';

/** Our stat keys and their values for one player, or null if ESPN has nothing for them. */
export function mapAthleteStats(
  raw: unknown,
  config: StatsConfig,
  endpoint: string,
): Record<string, number | null> {
  const parsed = parseOrThrow(EspnAthleteStats, raw, endpoint);
  const byName = new Map<string, number | null>();
  for (const category of parsed.splits.categories) {
    for (const stat of category.stats)
      byName.set(`${category.name}.${stat.name}`, stat.value ?? null);
  }
  const out: Record<string, number | null> = {};
  for (const [key, def] of Object.entries(config.stats)) {
    const value = byName.get(def.from) ?? null;
    out[key] = value === null ? null : roundTo(value, DECIMALS[def.format]);
  }
  return out;
}

// ESPN sends some numbers as 32-bit floats (66.66666865348816). Keep what the format shows,
// so a leader list never carries noise the graphic would have to trim.
const DECIMALS = { int: 0, dec1: 1, dec2: 2, pct1: 1 } as const;
const roundTo = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

// ESPN's athlete id is the end of our player id: "wku-mbb-5460050".
export function athleteIdOf(player: Pick<Player, 'id' | 'teamId' | 'sport'>): string | null {
  const prefix = `${player.teamId}-${player.sport}-`;
  return player.id.startsWith(prefix) ? player.id.slice(prefix.length) : null;
}

export interface StatsResult {
  lines: StatLine[];
  /** Players ESPN has no season stats for, because they have not played. Not a problem. */
  noStats: number;
  warnings: string[];
}

// Season stats for each player, one request each. A player who failed is a warning and the rest
// continue. A player ESPN answers 404 for has simply not played.
export async function collectStats(
  client: Client,
  options: {
    sport: EspnSport & Sport;
    season: string;
    players: readonly Player[];
    config: StatsConfig;
    fetchedAt: string;
  },
): Promise<StatsResult> {
  const year = espnSeasonYear(options.sport, options.season);
  const lines: StatLine[] = [];
  const warnings: string[] = [];
  let noStats = 0;
  for (const player of options.players) {
    const athleteId = athleteIdOf(player);
    if (!athleteId) continue;
    const endpoint = athleteStatsUrl(options.sport, year, athleteId);
    try {
      const stats = mapAthleteStats(await client.getJson(endpoint), options.config, endpoint);
      lines.push({
        subject: { kind: 'player', id: player.id },
        sport: options.sport,
        scope: 'season',
        gameId: null,
        stats,
        prov: { source: 'espn', fetchedAt: options.fetchedAt },
      });
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) noStats++;
      else warnings.push(`Stats for ${player.displayName} failed: ${(error as Error).message}`);
    }
  }
  return { lines, noStats, warnings };
}
