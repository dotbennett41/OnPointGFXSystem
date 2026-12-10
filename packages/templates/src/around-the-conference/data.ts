import { z } from 'zod';
import { Headline, TeamLook, nullableText, backgroundSport } from '../shared/data.ts';

// The data shape for template 5: a list of games as they are printed.

export const MAX_GAMES = 8;

export const GameTeam = z.object({
  team: TeamLook,
  /** Null for a game that has not been played. */
  score: z.number().int().nonnegative().nullable().default(null),
  /** The side that won a finished game. Neither side for a tie or a game not finished. */
  winner: z.boolean().default(false),
});
export type GameTeam = z.infer<typeof GameTeam>;

export const AroundGame = z.object({
  away: GameTeam,
  home: GameTeam,
  /** "FINAL", "FINAL/OT", or for a game not played the date and time. */
  status: z.string().min(1),
  /** Whether scores are drawn. */
  played: z.boolean(),
  /** The home team's game is picked out. */
  highlight: z.boolean().default(false),
});
export type AroundGame = z.infer<typeof AroundGame>;

export const AroundData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  /** "Conference USA". */
  title: z.string().min(1),
  /** "Men's basketball". */
  sportLabel: nullableText,
  games: z.array(AroundGame).min(1).max(MAX_GAMES),
  /** Typed by the producer. Never pulled from data. */
  headline: Headline,
});
export type AroundData = z.infer<typeof AroundData>;
