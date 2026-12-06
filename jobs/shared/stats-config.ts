import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Sport } from '@extra-point/schema';

// config/stats/<sport>.json: which season stats are kept and which leader lists are built.
// Edited by hand. The keys are ours; "from" points at ESPN's category and stat name.
export const StatsConfig = z.object({
  stats: z.record(
    z.string().min(1),
    z.object({
      label: z.string().min(1),
      short: z.string().min(1),
      format: z.enum(['int', 'dec1', 'dec2', 'pct1']),
      from: z.string().regex(/^[A-Za-z]+\.[A-Za-z0-9]+$/, 'looks like category.statName'),
    }),
  ),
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
    return config;
  } catch (error) {
    throw new Error(`config/stats/${sport}.json is invalid: ${(error as Error).message}`, {
      cause: error,
    });
  }
}
