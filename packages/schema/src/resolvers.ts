import { z } from 'zod';
import { Id, Sport, Text } from './common.ts';
import type { Game, Leaders, Player, Standings, StatLine } from './entities.ts';
import type { SeasonData, Snapshot } from './snapshot.ts';

// A rundown item's subject is a concrete id or a resolver evaluated against the current snapshot,
// so the show template fills itself each week.
export const Resolver = z.discriminatedUnion('name', [
  z.object({ name: z.literal('lastGame'), team: Id, sport: Sport }),
  z.object({ name: z.literal('nextGame'), team: Id, sport: Sport }),
  z.object({ name: z.literal('lastConferenceWeek'), sport: Sport }),
  z.object({ name: z.literal('standings'), sport: Sport }),
  z.object({
    name: z.literal('leaders'),
    sport: Sport,
    category: Text,
    scope: z.enum(['team', 'conference', 'national']),
  }),
  z.object({ name: z.literal('topPlayer'), team: Id, sport: Sport, category: Text }),
  // One player's stats for a game: "last" is the most recent game with a box score, or a game id.
  z.object({ name: z.literal('playerGameStats'), player: Id, game: Text }),
]);
export type Resolver = z.infer<typeof Resolver>;

export interface ResolveContext {
  snapshot: Snapshot;
  season: SeasonData;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function involves(game: Game, teamId: string): boolean {
  return game.homeTeamId === teamId || game.awayTeamId === teamId;
}

// "Now" is the snapshot's generation time, so a resolver gives the same answer all week.
function asOf(ctx: ResolveContext): number {
  return Date.parse(ctx.snapshot.meta.generatedAt);
}

export function lastGame(ctx: ResolveContext, team: string, sport: string): Game | null {
  const finals = Object.values(ctx.snapshot.games)
    .filter((g) => g.sport === sport && involves(g, team) && g.status === 'final')
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return finals[0] ?? null;
}

export function nextGame(ctx: ResolveContext, team: string, sport: string): Game | null {
  const upcoming = Object.values(ctx.snapshot.games)
    .filter(
      (g) =>
        g.sport === sport &&
        involves(g, team) &&
        g.status === 'scheduled' &&
        Date.parse(g.date) >= asOf(ctx),
    )
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return upcoming[0] ?? null;
}

// Final conference games in the seven days before the snapshot, for "Around the conference".
export function lastConferenceWeek(ctx: ResolveContext, sport: string): Game[] {
  const end = asOf(ctx);
  return Object.values(ctx.snapshot.games)
    .filter(
      (g) =>
        g.sport === sport &&
        g.status === 'final' &&
        g.conferenceGame === true &&
        Date.parse(g.date) <= end &&
        Date.parse(g.date) > end - WEEK_MS,
    )
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

// The home team's conference table for that sport.
export function standingsFor(ctx: ResolveContext, sport: string): Standings | null {
  const home = ctx.season.teams[ctx.snapshot.meta.homeTeamId];
  const table = ctx.snapshot.standings.filter((s) => s.sport === sport);
  return table.find((s) => s.conference === home?.conference) ?? table[0] ?? null;
}

export function leadersFor(
  ctx: ResolveContext,
  sport: string,
  category: string,
  scope: string,
): Leaders | null {
  return (
    ctx.snapshot.leaders.find(
      (l) => l.sport === sport && l.category === category && l.scope === scope,
    ) ?? null
  );
}

// The team's leader in a category, for a Player card or Head to head. The leader lists cover our team
// and our conference; any other opponent's leader comes from its players' season stats.
export function topPlayer(
  ctx: ResolveContext,
  team: string,
  sport: string,
  category: string,
): string | null {
  for (const scope of ['team', 'conference', 'national'] as const) {
    const leaders = leadersFor(ctx, sport, category, scope);
    const hit = leaders?.rows.find((r) => playerFor(ctx, r.subjectId)?.teamId === team);
    if (hit) return hit.subjectId;
  }
  return topFromStats(ctx, team, sport, category);
}

/** The best season value on a team, among players who were in at least half of its games. */
function topFromStats(
  ctx: ResolveContext,
  team: string,
  sport: string,
  category: string,
): string | null {
  const number = (line: StatLine, key: string) => {
    const value = line.stats[key];
    return typeof value === 'number' ? value : null;
  };
  const lines = ctx.snapshot.stats.filter(
    (l) =>
      l.scope === 'season' &&
      l.sport === sport &&
      l.subject.kind === 'player' &&
      number(l, category) !== null &&
      playerFor(ctx, l.subject.id)?.teamId === team,
  );
  const most = Math.max(0, ...lines.map((l) => number(l, 'gp') ?? 0));
  const best = lines
    .filter((l) => (number(l, 'gp') ?? most) >= most / 2)
    .sort((a, b) => number(b, category)! - number(a, category)!)[0];
  return best?.subject.id ?? null;
}

// A player from the season data, or a guest from a box score (an opponent's player the season
// data never loaded).
export function playerFor(ctx: ResolveContext, id: string): Player | null {
  return ctx.season.players[id] ?? ctx.snapshot.guestPlayers[id] ?? null;
}

/** The player's season line, or null when they have none (they have not played). */
export function playerSeasonStats(ctx: ResolveContext, playerId: string): StatLine | null {
  return (
    ctx.snapshot.stats.find(
      (l) => l.scope === 'season' && l.subject.kind === 'player' && l.subject.id === playerId,
    ) ?? null
  );
}

/** One game of a player's team, and the player's line in it, null when they did not play. */
export interface PlayerGame {
  game: Game;
  line: StatLine | null;
}

// The games a card can show for a player: their team's finished games that have a box score,
// newest first. The line is null for a game the player sat out.
export function playerGames(ctx: ResolveContext, playerId: string): PlayerGame[] {
  const player = playerFor(ctx, playerId);
  if (!player) return [];
  const withBox = new Set(
    ctx.snapshot.stats.filter((l) => l.scope === 'game' && l.gameId).map((l) => l.gameId),
  );
  return Object.values(ctx.snapshot.games)
    .filter(
      (g) =>
        g.sport === player.sport &&
        involves(g, player.teamId) &&
        g.status === 'final' &&
        withBox.has(g.id),
    )
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
    .map((game) => ({
      game,
      line:
        ctx.snapshot.stats.find(
          (l) => l.scope === 'game' && l.gameId === game.id && l.subject.id === playerId,
        ) ?? null,
    }));
}

// A player's stats for "last" (their team's most recent game with a box score) or a game id.
// The most recent game is the team's, not the player's: a player who sat out the last game gets
// that game with no line, so a Player card says so instead of quietly showing an older game.
// Null when the player is unknown or the game is not one of their team's box-score games.
export function playerGameStats(
  ctx: ResolveContext,
  playerId: string,
  which: string,
): PlayerGame | null {
  const games = playerGames(ctx, playerId);
  return which === 'last' ? (games[0] ?? null) : (games.find((g) => g.game.id === which) ?? null);
}

export function resolve(ctx: ResolveContext, r: Resolver) {
  switch (r.name) {
    case 'lastGame':
      return lastGame(ctx, r.team, r.sport);
    case 'nextGame':
      return nextGame(ctx, r.team, r.sport);
    case 'lastConferenceWeek':
      return lastConferenceWeek(ctx, r.sport);
    case 'standings':
      return standingsFor(ctx, r.sport);
    case 'leaders':
      return leadersFor(ctx, r.sport, r.category, r.scope);
    case 'topPlayer':
      return topPlayer(ctx, r.team, r.sport, r.category);
    case 'playerGameStats':
      return playerGameStats(ctx, r.player, r.game);
  }
}
