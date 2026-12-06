import type { Game, GameStatus, Sport, TeamRecord } from '@extra-point/schema';
import type { EspnEvent, EspnTeamResponse } from './types.ts';

export interface MapContext {
  sport: Sport;
  /** ESPN team id to our own stable team id. Teams not in here are reported, never guessed. */
  crosswalk: Readonly<Record<string, string>>;
  /** Our team id to ESPN's conference group id, used to tell conference games apart. */
  groupOf: Readonly<Record<string, string>>;
  fetchedAt: string;
}

export type MapResult =
  { kind: 'game'; game: Game } | { kind: 'unmapped'; teams: { espnId: string; name: string }[] };

const SOURCE = 'espn';

export function mapStatus(type: { name: string; state: string }): GameStatus {
  const name = type.name.toUpperCase();
  if (name.includes('POSTPONED')) return 'postponed';
  if (name.includes('CANCEL')) return 'canceled';
  if (type.state === 'post') return 'final';
  if (type.state === 'in') return 'in_progress';
  return 'scheduled';
}

// The schedule gives scores as { value, displayValue }, the scoreboard as a string.
function parseScore(raw: unknown): number | null {
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const n = Number.parseInt(raw, 10);
    return Number.isNaN(n) ? null : n;
  }
  if (typeof raw === 'object' && raw !== null && 'value' in raw) {
    const value = (raw as { value?: unknown }).value;
    return typeof value === 'number' ? value : null;
  }
  return null;
}

// Game ids use the US Eastern date, because a 7 p.m. tip is already tomorrow in UTC.
// A game moved to another day gets a new id.
function easternDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));
}

function conferenceGame(
  flag: boolean | undefined,
  homeId: string,
  awayId: string,
  groupOf: MapContext['groupOf'],
): boolean | null {
  if (typeof flag === 'boolean') return flag;
  const home = groupOf[homeId];
  const away = groupOf[awayId];
  if (home === undefined || away === undefined) return null;
  return home === away;
}

export function mapEvent(event: EspnEvent, ctx: MapContext): MapResult {
  const competition = event.competitions[0];
  if (!competition) throw new Error(`ESPN event ${event.id} has no competition`);
  const home = competition.competitors.find((c) => c.homeAway === 'home');
  const away = competition.competitors.find((c) => c.homeAway === 'away');
  if (!home || !away) throw new Error(`ESPN event ${event.id} is missing a home or away team`);

  const homeId = ctx.crosswalk[home.team.id];
  const awayId = ctx.crosswalk[away.team.id];
  if (!homeId || !awayId) {
    const teams = [home, away]
      .filter((c) => !ctx.crosswalk[c.team.id])
      .map((c) => ({ espnId: c.team.id, name: c.team.displayName }));
    return { kind: 'unmapped', teams };
  }

  const status = mapStatus(competition.status.type);
  const hasScore = status === 'final' || status === 'in_progress';
  const homeScore = parseScore(home.score);
  const awayScore = parseScore(away.score);
  const score =
    hasScore && homeScore !== null && awayScore !== null
      ? { home: homeScore, away: awayScore }
      : null;

  const homeLines = home.linescores ?? [];
  const awayLines = away.linescores ?? [];
  const periods =
    hasScore && homeLines.length > 0 && homeLines.length === awayLines.length
      ? homeLines.map((line, i) => ({ home: line.value, away: awayLines[i]?.value ?? 0 }))
      : null;

  const iso = new Date(competition.date).toISOString();
  const broadcast = competition.broadcasts?.map((b) => b.media?.shortName).find(Boolean) ?? null;

  const game: Game = {
    id: `${ctx.sport}-${easternDate(iso)}-${homeId}-${awayId}`,
    sport: ctx.sport,
    date: iso,
    homeTeamId: homeId,
    awayTeamId: awayId,
    status,
    score,
    periods,
    venue: competition.venue?.fullName ?? null,
    broadcast,
    conferenceGame: conferenceGame(competition.conferenceCompetition, homeId, awayId, ctx.groupOf),
    ...(competition.timeValid === false ? { timeTbd: true } : {}),
    prov: { source: SOURCE, fetchedAt: ctx.fetchedAt },
  };
  return { kind: 'game', game };
}

// Overall record and streak from the team endpoint. ESPN's team endpoint carries no
// conference, home or away split, so those stay null until the NCAA standings fill them.
export function mapRecord(
  response: EspnTeamResponse,
  ourTeamId: string,
  sport: Sport,
  fetchedAt: string,
  hasTies: boolean,
): TeamRecord | null {
  const items = response.team.record?.items ?? [];
  const overall = items.find((i) => i.type === 'total') ?? items[0];
  if (!overall) return null;
  const stat = (name: string) => overall.stats.find((s) => s.name === name)?.value;
  const wins = stat('wins');
  const losses = stat('losses');
  if (wins === undefined || losses === undefined) return null;

  // ESPN reports the streak as a signed number: positive is wins, negative is losses.
  const streak = stat('streak');
  const streakText =
    streak === undefined || streak === 0 ? null : `${streak > 0 ? 'W' : 'L'}${Math.abs(streak)}`;

  // ESPN folds the splits into the same item. Missing numbers stay null, never zero.
  const split = (winKey: string, lossKey: string, tieKey: string) => {
    const w = stat(winKey);
    const l = stat(lossKey);
    return w === undefined || l === undefined
      ? null
      : { wins: w, losses: l, ties: hasTies ? (stat(tieKey) ?? 0) : null };
  };

  return {
    teamId: ourTeamId,
    sport,
    overall: { wins, losses, ties: hasTies ? (stat('ties') ?? 0) : null },
    conference: split('conferenceWins', 'conferenceLosses', 'conferenceTies'),
    home: split('homeWins', 'homeLosses', 'homeTies'),
    away: split('roadWins', 'roadLosses', 'roadTies'),
    streak: streakText,
    prov: { source: SOURCE, fetchedAt },
  };
}
