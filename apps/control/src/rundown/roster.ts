import type { Player, Sport } from '@extra-point/schema';
import { homeTeamId, type RundownEnv } from './env.ts';
import type { PlayerRef, RundownItem } from './item.ts';
import { KINDS, playerIdFor } from './kinds.ts';
import { resolveItem, type ItemStatus } from './resolve.ts';

// Who can be put on a player graphic, and what would happen if they were. Players come from the
// season roster and from box-score guests, so an opponent who played WKU can be picked too. Nothing
// here touches the page: judging a player is building the graphic with them and reading the result.

export type Side = 'left' | 'right' | null;

export interface RosterRow {
  id: string;
  name: string;
  jersey: string | null;
  position: string | null;
  teamId: string;
  teamName: string;
}

const allPlayers = (env: RundownEnv): Player[] => [
  ...Object.values(env.season.players),
  ...Object.values(env.snapshot.guestPlayers),
];

const row = (env: RundownEnv, p: Player): RosterRow => ({
  id: p.id,
  name: p.displayName,
  jersey: p.jersey,
  position: p.position,
  teamId: p.teamId,
  teamName: env.season.teams[p.teamId]?.school ?? p.teamId,
});

/** Jersey number order ("00" before "1"), people without a number last, then by name. */
const byJersey = (a: RosterRow, b: RosterRow) => {
  const na = a.jersey === null ? Infinity : Number(a.jersey);
  const nb = b.jersey === null ? Infinity : Number(b.jersey);
  if (Number.isNaN(na) || Number.isNaN(nb) || na === nb) return a.name.localeCompare(b.name);
  return na - nb;
};

export function rosterFor(env: RundownEnv, teamId: string, sport: Sport): RosterRow[] {
  return allPlayers(env)
    .filter((p) => p.teamId === teamId && p.sport === sport)
    .map((p) => row(env, p))
    .sort(byJersey);
}

/** Teams that have at least one player in this sport, the home team first. */
export function teamsWithPlayers(env: RundownEnv, sport: Sport): { id: string; label: string }[] {
  const ids = new Set(
    allPlayers(env)
      .filter((p) => p.sport === sport)
      .map((p) => p.teamId),
  );
  const home = homeTeamId(env);
  return [...ids]
    .map((id) => ({ id, label: env.season.teams[id]?.school ?? id }))
    .sort((a, b) => (a.id === home ? -1 : b.id === home ? 1 : a.label.localeCompare(b.label)));
}

/** Players whose name or team has every word typed, for the search box in the swap panel. */
export function searchPlayers(
  env: RundownEnv,
  sport: Sport,
  query: string,
  limit = 12,
): RosterRow[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return allPlayers(env)
    .filter((p) => p.sport === sport)
    .map((p) => row(env, p))
    .filter((r) => words.every((w) => `${r.name} ${r.teamName}`.toLowerCase().includes(w)))
    .sort(byJersey)
    .slice(0, limit);
}

/** The player's choice on this side: a person, and where their stats come from. */
export function playerChoice(
  item: RundownItem,
  side: Side,
): { player: PlayerRef; which: string } | null {
  const raw = side ? item.params[side] : item.params;
  if (!raw || typeof raw !== 'object') return null;
  const { player, which } = raw as { player?: PlayerRef; which?: string };
  return player ? { player, which: which ?? 'season' } : null;
}

/** The item with a different person on one side. Stats stay where they were (season, last game). */
export function withPlayer(item: RundownItem, side: Side, playerId: string): RundownItem {
  const params = { ...item.params };
  if (side) params[side] = { ...(params[side] as object), player: { id: playerId } };
  else params['player'] = { id: playerId };
  return { ...item, params };
}

export function playerIdOn(item: RundownItem, side: Side, env: RundownEnv): string | null {
  const choice = playerChoice(item, side);
  if (!choice) return null;
  try {
    return playerIdFor(choice.player, env);
  } catch {
    return null;
  }
}

export interface Judged {
  status: ItemStatus;
  /** One sentence, for a flag beside the name. Null when nothing is wrong. */
  reason: string | null;
}

/** What the graphic would be like with this person: ready, drawn with a gap, or not drawn at all. */
export function judgePlayer(
  item: RundownItem,
  side: Side,
  playerId: string,
  env: RundownEnv,
): Judged {
  const result = resolveItem(withPlayer(item, side, playerId), env);
  return { status: result.status, reason: result.reasons[0]?.text ?? null };
}

const teamOf = (env: RundownEnv, playerId: string) =>
  allPlayers(env).find((p) => p.id === playerId)?.teamId ?? null;

/** The next person on the same team after this player, in jersey order, wrapping round. */
export function nextOnTeam(item: RundownItem, side: Side, env: RundownEnv): string | null {
  const current = playerIdOn(item, side, env);
  if (!current || !item.sport) return null;
  const team = teamOf(env, current);
  if (!team) return null;
  const roster = rosterFor(env, team, item.sport);
  if (roster.length < 2) return null;
  const at = roster.findIndex((r) => r.id === current);
  return roster[(at + 1) % roster.length]!.id;
}

/**
 * The right player of a Head to head moved onto the left player's team: the first person on that
 * team who is not the left player, so the two are not the same person.
 */
export function sameTeamAsLeft(item: RundownItem, env: RundownEnv): string | null {
  const left = playerIdOn(item, 'left', env);
  if (!left || !item.sport) return null;
  const team = teamOf(env, left);
  if (!team) return null;
  const mate = rosterFor(env, team, item.sport).find((r) => r.id !== left);
  return mate?.id ?? null;
}

/** Whether an item draws players on the sides this says. */
export const playerSides = (item: RundownItem): Side[] =>
  item.template === 'head-to-head'
    ? ['left', 'right']
    : item.template === 'player-card'
      ? [null]
      : [];

export const isPlayerItem = (item: RundownItem) =>
  playerSides(item).length > 0 && !!KINDS[item.template];
