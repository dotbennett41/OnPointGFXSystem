import { z } from 'zod';
import { PlayerLook, nullableText, backgroundSport } from '../shared/data.ts';
import { StatRow } from '../shared/stats.ts';

// Template 9: one player, with key stats from the season or from one game.

export const MAX_CARD_STATS = 6;

export const PlayerCardData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  player: PlayerLook,
  scope: z.enum(['season', 'game']),
  /** What the stats are: "2026-27 season", or "vs. Louisiana Tech, W 78-71" for a game. */
  caption: z.string().min(1),
  /** "Sat, Dec 5". For a game, when it was played. */
  detail: nullableText,
  stats: z.array(StatRow).max(MAX_CARD_STATS),
  /** Said in place of the stats when there are none: "Did not play in this game". */
  note: nullableText,
});
export type PlayerCardData = z.infer<typeof PlayerCardData>;
