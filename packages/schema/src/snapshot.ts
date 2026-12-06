import { z } from 'zod';
import { Game, Leaders, Player, Standings, StatLine, Team, TeamRecord } from './entities.ts';
import { Id, IsoDateTime, SCHEMA_VERSION, Text } from './common.ts';

const SourceStatus = z.object({ name: Text, ok: z.boolean() });

// Written by the weekly pull. One per week, never edited after publishing.
export const Snapshot = z.object({
  meta: z.object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    week: z.string().regex(/^\d{4}-W\d{2}$/),
    generatedAt: IsoDateTime,
    homeTeamId: Id,
    // Which season data file this snapshot was built against. Publish and Load compare this.
    seasonDataVersion: Text,
    sources: z.array(SourceStatus),
    errors: z.number().int().nonnegative(),
    warnings: z.number().int().nonnegative(),
  }),
  games: z.record(Id, Game),
  records: z.array(TeamRecord),
  standings: z.array(Standings),
  stats: z.array(StatLine),
  leaders: z.array(Leaders),
  // Players who are in a box score but not in the season data: the roster of a non-conference
  // opponent is never loaded. Same shape as any player, with no headshot. Absent in older
  // snapshots, so it reads as empty.
  guestPlayers: z.record(Id, Player).default({}),
});
export type Snapshot = z.infer<typeof Snapshot>;

// Written by season setup, once per sport when rosters post.
export const SeasonData = z.object({
  meta: z.object({
    schemaVersion: z.literal(SCHEMA_VERSION),
    season: Text,
    version: Text,
    generatedAt: IsoDateTime,
    homeTeamId: Id,
  }),
  teams: z.record(Id, Team),
  players: z.record(Id, Player),
});
export type SeasonData = z.infer<typeof SeasonData>;
