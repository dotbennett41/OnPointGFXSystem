import { z } from 'zod';
import { Headline, TeamLook, nullableText, backgroundSport } from '../shared/data.ts';

// Template 8: two teams about to play, with records, a few comparisons, and when and where.

export const MAX_MATCHUP_ROWS = 4;

export const MatchupSide = z.object({
  team: TeamLook,
  /** Overall record: "12-3". */
  record: nullableText,
});
export type MatchupSide = z.infer<typeof MatchupSide>;

export const MatchupRow = z.object({
  /** "CONFERENCE", "HOME / ROAD". */
  label: z.string().min(1),
  away: z.string().min(1),
  home: z.string().min(1),
});
export type MatchupRow = z.infer<typeof MatchupRow>;

export const MatchupData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  away: MatchupSide,
  home: MatchupSide,
  /** Only comparisons both teams have. Empty is fine: the card is then the teams and records. */
  rows: z.array(MatchupRow).max(MAX_MATCHUP_ROWS).default([]),
  /** "Sat, Dec 5". */
  date: z.string().min(1),
  /** "7:00 PM CT", or "TBA" when the time is not set. */
  time: nullableText,
  venue: nullableText,
  /** "ESPN+". */
  tv: nullableText,
  sportLabel: nullableText,
  headline: Headline,
});
export type MatchupData = z.infer<typeof MatchupData>;
