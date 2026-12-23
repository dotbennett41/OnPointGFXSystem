import { z } from 'zod';
import { Id, IsoDateTime, NullableText, Provenance, Sport, Text } from './common.ts';

const HexColor = z.string().regex(/^[0-9a-fA-F]{6}$/);

// ESPN team ids differ per sport (98 is WKU in basketball, a different school in baseball),
// so source ids are keyed by sport.
const SourceIds = z.object({
  espn: NullableText,
  ncaa: NullableText,
  sidearm: NullableText,
});

export const Team = z.object({
  id: Id,
  school: Text,
  shortName: Text,
  abbrev: Text,
  mascot: NullableText,
  conference: NullableText,
  colors: z.object({ primary: HexColor.nullable(), secondary: HexColor.nullable() }),
  logos: z.object({
    primary: NullableText,
    onDark: NullableText,
    onLight: NullableText,
    /** What to draw on the team's own color when the primary logo would vanish on it. */
    onColor: NullableText.optional(),
  }),
  sourceIds: z.partialRecord(Sport, SourceIds),
  prov: Provenance,
});
export type Team = z.infer<typeof Team>;

export const Player = z.object({
  id: Id,
  teamId: Id,
  sport: Sport,
  season: Text,
  firstName: Text,
  lastName: Text,
  // What graphics print.
  displayName: Text,
  // A string, because jerseys can be "00".
  jersey: NullableText,
  position: NullableText,
  classYear: NullableText,
  hometown: NullableText,
  height: NullableText,
  headshot: z.object({
    cutout: NullableText,
    original: NullableText,
    source: NullableText,
  }),
  prov: Provenance,
});
export type Player = z.infer<typeof Player>;

export const GameStatus = z.enum(['scheduled', 'in_progress', 'final', 'postponed', 'canceled']);
export type GameStatus = z.infer<typeof GameStatus>;

export const Game = z.object({
  id: Id,
  sport: Sport,
  date: IsoDateTime,
  homeTeamId: Id,
  awayTeamId: Id,
  status: GameStatus,
  score: z
    .object({ home: z.number().int().nonnegative(), away: z.number().int().nonnegative() })
    .nullable(),
  // A line score when the source has one: one entry per period.
  periods: z
    .array(z.object({ home: z.number().int().nonnegative(), away: z.number().int().nonnegative() }))
    .nullable(),
  venue: NullableText,
  broadcast: NullableText,
  conferenceGame: z.boolean().nullable(),
  // True when the source has not set a start time yet, so `date` carries a placeholder time.
  // Absent means the time is known, which is every game in snapshots written before this field.
  timeTbd: z.boolean().optional(),
  prov: Provenance,
});
export type Game = z.infer<typeof Game>;

// Win-loss as numbers, with ties only where the sport has them.
export const WinLoss = z.object({
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  ties: z.number().int().nonnegative().nullable(),
});
export type WinLoss = z.infer<typeof WinLoss>;

export const TeamRecord = z.object({
  teamId: Id,
  sport: Sport,
  overall: WinLoss,
  conference: WinLoss.nullable(),
  home: WinLoss.nullable(),
  away: WinLoss.nullable(),
  streak: NullableText,
  prov: Provenance,
});
export type TeamRecord = z.infer<typeof TeamRecord>;

export const Standings = z.object({
  sport: Sport,
  conference: Text,
  asOf: IsoDateTime,
  rows: z.array(
    z.object({
      teamId: Id,
      rank: z.number().int().positive(),
      overall: WinLoss,
      conference: WinLoss.nullable(),
      // Baseball and softball use games back, soccer and volleyball use points.
      gamesBack: z.number().nullable(),
      points: z.number().nullable(),
    }),
  ),
  prov: Provenance,
});
export type Standings = z.infer<typeof Standings>;

// stats is a map of keys defined per sport in config/stats/<sport>.json.
export const StatLine = z.object({
  subject: z.object({ kind: z.enum(['player', 'team']), id: Id }),
  sport: Sport,
  scope: z.enum(['season', 'game']),
  gameId: Id.nullable(),
  stats: z.record(z.string(), z.union([z.number(), z.string()]).nullable()),
  prov: Provenance,
});
export type StatLine = z.infer<typeof StatLine>;

export const Leaders = z.object({
  sport: Sport,
  scope: z.enum(['team', 'conference', 'national']),
  category: Text,
  rows: z.array(z.object({ subjectId: Id, value: z.union([z.number(), z.string()]) })),
  prov: Provenance,
});
export type Leaders = z.infer<typeof Leaders>;
