import { z } from 'zod';
import type { StatLine } from '@extra-point/schema';

// Stat rows for cards: which stats a player's card shows, in order, formatted for print. The
// definitions come from config/stats/<sport>.json, which the control app loads. Only the parts a
// card needs are described here, so the templates never depend on the jobs.

export const StatRow = z.object({
  /** "PPG". The short label printed under the value. */
  label: z.string().min(1),
  /** "18.4", "47.3%", "7-14". Already formatted. */
  value: z.string().min(1),
});
export type StatRow = z.infer<typeof StatRow>;

export type StatFormat = 'int' | 'dec1' | 'dec2' | 'pct1' | 'text';
export interface StatDef {
  label: string;
  short: string;
  format: StatFormat;
  better?: 'high' | 'low';
}

/** The parts of config/stats/<sport>.json that cards use. The jobs' StatsConfig fits this. */
export interface CardStatsConfig {
  stats: Readonly<Record<string, StatDef>>;
  gameStats: Readonly<Record<string, StatDef>>;
  groups: Readonly<Record<string, { positions: readonly string[] }>>;
  cards: Readonly<Record<string, { season: readonly string[]; game: readonly string[] }>>;
  /** Leader lists: the name of each, and the season stat it ranks. */
  leaders?: Readonly<Record<string, { label: string; stat: string }>>;
}

export type StatScope = 'season' | 'game';

/** A value as it is printed. Null when there is nothing to print (a missing or empty stat). */
export function formatStat(def: StatDef, value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (def.format === 'text') return String(value);
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  switch (def.format) {
    case 'int':
      return String(Math.round(n));
    case 'dec1':
      return n.toFixed(1);
    case 'dec2':
      return n.toFixed(2);
    case 'pct1':
      return `${n.toFixed(1)}%`;
  }
}

/**
 * The stat group a position belongs to: "all" for a sport with no groups, null when the position
 * is in none (a lineman has no stat row). Same rule as the jobs' groupForPosition.
 */
export function statGroup(config: CardStatsConfig, position: string | null): string | null {
  const groups = Object.entries(config.groups);
  if (groups.length === 0) return 'all';
  if (!position) return null;
  const wanted = position.trim().toUpperCase();
  return groups.find(([, g]) => g.positions.includes(wanted))?.[0] ?? null;
}

/** The key stats for a group, in priority order. Empty when the group has none. */
export function cardKeys(
  config: CardStatsConfig,
  group: string | null,
  scope: StatScope,
): readonly string[] {
  return (group && config.cards[group]?.[scope]) || [];
}

/**
 * The stat rows for a line: the group's key stats in order, skipping any the player does not
 * have, up to `count`. Empty when there is no line or no key stats for the position.
 */
export function statRows(
  config: CardStatsConfig,
  position: string | null,
  scope: StatScope,
  line: StatLine | null,
  count: number,
): StatRow[] {
  if (!line) return [];
  const defs = scope === 'season' ? config.stats : config.gameStats;
  const rows: StatRow[] = [];
  for (const key of cardKeys(config, statGroup(config, position), scope)) {
    const def = defs[key];
    const value = def ? formatStat(def, line.stats[key]) : null;
    if (def && value !== null) rows.push({ label: def.short, value });
    if (rows.length === count) break;
  }
  return rows;
}
