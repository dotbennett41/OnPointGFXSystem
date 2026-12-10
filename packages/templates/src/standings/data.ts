import { z } from 'zod';
import { Headline, TeamLook, nullableText, backgroundSport } from '../shared/data.ts';

// The data shape for template 7: a conference table, as it is printed, not as it is stored.
// The control app works out the rank text, the record text and the sport's own column.

export const MAX_ROWS = 16;

export const StandingsRow = z.object({
  /** "1", or "T3" for a tie. */
  rank: z.string().min(1),
  team: TeamLook,
  /** Conference record. Null for a table ordered by overall record alone (volleyball). */
  conference: nullableText,
  overall: nullableText,
  /** Games back or points, whichever the sport uses. */
  extra: nullableText,
  /** The home team's row is picked out. */
  highlight: z.boolean().default(false),
});
export type StandingsRow = z.infer<typeof StandingsRow>;

export const StandingsData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  /** "Conference USA". */
  title: z.string().min(1),
  /** "Men's basketball". */
  sportLabel: nullableText,
  /** The heading of the sport's own column: "GB" or "PTS". Null when no row has one. */
  extraLabel: nullableText,
  rows: z.array(StandingsRow).min(1).max(MAX_ROWS),
  /** A fact about the table, such as "Ordered by overall record". */
  note: nullableText,
  /** Typed by the producer. Never pulled from data. */
  headline: Headline,
});
export type StandingsData = z.infer<typeof StandingsData>;
