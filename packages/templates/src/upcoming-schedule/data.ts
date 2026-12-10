import { z } from 'zod';
import { Headline, TeamLook, nullableText, backgroundSport } from '../shared/data.ts';

// The data shape for template 6: a team's next games as they are printed.

export const MAX_SCHEDULE_GAMES = 6;

export const ScheduleGame = z.object({
  /** "Sat, Dec 5". */
  date: z.string().min(1),
  /** "7:00 PM CT", or "TBA" when the time is not set. */
  time: z.string().min(1),
  /** "vs" at home, "at" on the road. */
  site: z.enum(['home', 'away']),
  opponent: TeamLook,
  /** The opponent's record, when the snapshot has it. */
  record: nullableText,
  /** "ESPN+". */
  tv: nullableText,
});
export type ScheduleGame = z.infer<typeof ScheduleGame>;

export const ScheduleData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  team: TeamLook,
  /** "Men's basketball". */
  sportLabel: nullableText,
  games: z.array(ScheduleGame).min(1).max(MAX_SCHEDULE_GAMES),
  /** Typed by the producer. Never pulled from data. */
  headline: Headline,
});
export type ScheduleData = z.infer<typeof ScheduleData>;
