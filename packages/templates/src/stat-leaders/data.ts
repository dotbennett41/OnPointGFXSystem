import { z } from 'zod';
import { Headline, PlayerLook, nullableText, backgroundSport } from '../shared/data.ts';

// Template 10: the top players in a stat category.

export const MAX_LEADERS = 5;

export const LeaderRow = z.object({
  /** "1", or "T2" for a tie. */
  rank: z.string().min(1),
  player: PlayerLook,
  /** "18.4", "47.3%". Already formatted. */
  value: z.string().min(1),
});
export type LeaderRow = z.infer<typeof LeaderRow>;

export const LeadersData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  /** The category: "Points per game". */
  title: z.string().min(1),
  /** Whose leaders: "Conference USA · Men's basketball". */
  subtitle: nullableText,
  /** Show each player's school under the name. For a conference list, not for one team's. */
  showTeam: z.boolean().default(false),
  rows: z.array(LeaderRow).min(1).max(MAX_LEADERS),
  /** Typed by the producer. */
  headline: Headline,
});
export type LeadersData = z.infer<typeof LeadersData>;
