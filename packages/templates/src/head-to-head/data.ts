import { z } from 'zod';
import { PlayerLook, nullableText, backgroundSport } from '../shared/data.ts';

// Template 12: two players side by side, with the stats both have.

export const MAX_H2H_ROWS = 6;

export const H2HSide = z.object({
  player: PlayerLook,
  /** What this side's stats are: "2026-27 season", or "vs. Louisiana Tech, W 78-71". */
  caption: z.string().min(1),
  /** "Sat, Dec 5" for a game. */
  detail: nullableText,
});
export type H2HSide = z.infer<typeof H2HSide>;

export const H2HRow = z.object({
  /** "PPG". */
  label: z.string().min(1),
  left: z.string().min(1),
  right: z.string().min(1),
  /** Whose value is better, by the stat's own rule (lower turnovers win). Null for a tie, and for
   *  a stat that cannot be compared (made-attempted text). */
  better: z.enum(['left', 'right']).nullable().default(null),
});
export type H2HRow = z.infer<typeof H2HRow>;

export const HeadToHeadData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  left: H2HSide,
  right: H2HSide,
  /** At least one row: with no stats in common the graphic cannot be built, so it never goes to air. */
  rows: z.array(H2HRow).min(1).max(MAX_H2H_ROWS),
  /** "Men's basketball". */
  sportLabel: nullableText,
});
export type HeadToHeadData = z.infer<typeof HeadToHeadData>;
