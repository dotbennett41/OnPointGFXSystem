import { z } from 'zod';
import { Id, Sport, Text } from './common.ts';
import type { Game, Leaders, Standings } from './entities.ts';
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

// The team's leader in a category, for a Player card.
export function topPlayer(
  ctx: ResolveContext,
  team: string,
  sport: string,
  category: string,
): string | null {
  for (const scope of ['team', 'conference', 'national'] as const) {
    const leaders = leadersFor(ctx, sport, category, scope);
    const hit = leaders?.rows.find((r) => ctx.season.players[r.subjectId]?.teamId === team);
    if (hit) return hit.subjectId;
  }
  return null;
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
  }
}
