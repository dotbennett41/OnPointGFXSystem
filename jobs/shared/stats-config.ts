import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Sport } from '@extra-point/schema';

// config/stats/<sport>.json: which stats are kept, which leader lists are built, and which stats
// a card shows. Edited by hand. The keys are ours; "from" points at the source's name for it.
const Better = z.enum(['high', 'low']).default('high');

export const StatsConfig = z.object({
  /** Season stats, from ESPN's athlete statistics. "from" is "category.statName". */
  stats: z.record(
    z.string().min(1),
    z.object({
      label: z.string().min(1),
      short: z.string().min(1),
      format: z.enum(['int', 'dec1', 'dec2', 'pct1']),
      from: z.string().regex(/^[A-Za-z]+\.[A-Za-z0-9]+$/, 'looks like category.statName'),
      /** Whether a higher or lower value wins in Head to head. */
      better: Better,
    }),
  ),
  /** One game's stats, from ESPN's box score. "from" is "group.COLUMN", as the box score labels it. */
  gameStats: z
    .record(
      z.string().min(1),
      z.object({
        label: z.string().min(1),
        short: z.string().min(1),
        /** "text" is printed as ESPN gives it, such as 7-14 or 22/34. */
        format: z.enum(['int', 'dec1', 'dec2', 'pct1', 'text']),
        from: z.string().regex(/^[A-Za-z]+\..+$/, 'looks like group.COLUMN'),
        better: Better,
      }),
    )
    .default({}),
  /** Football sorts players into groups by roster position. Sports with none have the group "all". */
  groups: z
    .record(
      z.string().min(1),
      z.object({ label: z.string().min(1), positions: z.array(z.string().min(1)) }),
    )
    .default({}),
  /** Key stats per group, most important first, for the Player card and Head to head. */
  cards: z
    .record(
      z.string().min(1),
      z.object({ season: z.array(z.string().min(1)), game: z.array(z.string().min(1)) }),
    )
    .default({}),
  leaders: z.record(
    z.string().min(1),
    z.object({
      label: z.string().min(1),
      stat: z.string().min(1),
      /** Keeps a player out of the list until this other stat reaches a minimum. */
      qualify: z.object({ stat: z.string().min(1), min: z.number() }).optional(),
    }),
  ),
});
export type StatsConfig = z.infer<typeof StatsConfig>;

export const ALL_GROUP = 'all';
export type CardSource = 'season' | 'game';

/**
 * The group a roster position belongs to: "all" for a sport with no groups, null when the
 * position is in none (a lineman has no stat row), so the card falls back.
 */
export function groupForPosition(config: StatsConfig, position: string | null): string | null {
  const groups = Object.entries(config.groups);
  if (groups.length === 0) return ALL_GROUP;
  if (!position) return null;
  const wanted = position.trim().toUpperCase();
  return groups.find(([, g]) => g.positions.includes(wanted))?.[0] ?? null;
}

/** The key stats for a group, in priority order. Empty when the group has none. */
export function cardStatKeys(
  config: StatsConfig,
  group: string | null,
  source: CardSource,
): string[] {
  return (group && config.cards[group]?.[source]) || [];
}

const CONFIG = new URL('../../config/stats/', import.meta.url);

/** The stats config for a sport, or null when the sport has none (no stats are pulled for it). */
export async function loadStatsConfig(sport: Sport): Promise<StatsConfig | null> {
  let text: string;
  try {
    text = await readFile(new URL(`${sport}.json`, CONFIG), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const config = StatsConfig.parse(JSON.parse(text));
    for (const [name, leader] of Object.entries(config.leaders)) {
      for (const key of [leader.stat, leader.qualify?.stat]) {
        if (key && !config.stats[key]) {
          throw new Error(`leader "${name}" uses the unknown stat "${key}"`);
        }
      }
    }
    checkStatsConfig(config);
    return config;
  } catch (error) {
    throw new Error(`config/stats/${sport}.json is invalid: ${(error as Error).message}`, {
      cause: error,
    });
  }
}

// A typo in a key would silently drop a stat from a card, so every reference is checked.
export function checkStatsConfig(config: StatsConfig): void {
  const groupNames = Object.keys(config.groups);
  const seen = new Map<string, string>();
  for (const [name, group] of Object.entries(config.groups)) {
    for (const position of group.positions) {
      const other = seen.get(position);
      if (other) throw new Error(`position ${position} is in both "${other}" and "${name}"`);
      seen.set(position, name);
    }
  }
  const allowed = groupNames.length === 0 ? [ALL_GROUP] : groupNames;
  for (const [group, card] of Object.entries(config.cards)) {
    if (!allowed.includes(group)) throw new Error(`cards has the unknown group "${group}"`);
    for (const key of card.season) {
      if (!config.stats[key])
        throw new Error(`cards.${group}.season uses the unknown stat "${key}"`);
    }
    for (const key of card.game) {
      if (!config.gameStats[key]) {
        throw new Error(`cards.${group}.game uses the unknown game stat "${key}"`);
      }
    }
  }
  for (const group of allowed) {
    if (Object.keys(config.cards).length > 0 && !config.cards[group]) {
      throw new Error(`cards has nothing for the group "${group}"`);
    }
  }
}
