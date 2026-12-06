import type { Game, Player, ResolveContext, StatLine, Team } from '@extra-point/schema';
import { playerFor, playerGameStats, playerSeasonStats } from '@extra-point/schema';
import { formatWhen } from '../final-score/from-schema.ts';
import { playerLookFromPlayer, type AssetUrl } from '../shared/data.ts';
import { statGroup, statRows, type CardStatsConfig } from '../shared/stats.ts';
import { MAX_CARD_STATS, type PlayerCardData } from './data.ts';

// Turns a player and a choice of stats into what the Player card prints. Runs in the control app.
// Two layers: playerCardFromParts takes entities that are already chosen, and playerCardFromContext
// picks them from a snapshot: the season, the team's most recent game, or one game by id.

const DEFAULT_STATS = 4;

export interface PlayerCardParts {
  player: Player;
  team: Team;
  /** The sport's stats config, or null when the sport has none (the card says so). */
  config: CardStatsConfig | null;
  scope: 'season' | 'game';
  /** The season line, or the player's line in the game. Null when they have none. */
  line: StatLine | null;
  /** For a game card: the game, and the other team in it. */
  game?: { game: Game; opponent: Team } | null;
  /** How many stats, 1 to 6. */
  count?: number;
  timezone: string;
  assetUrl?: AssetUrl;
}

/** "vs. Louisiana Tech, W 78-71" from the player's team's side. */
export function gameCaption(game: Game, teamId: string, opponent: Team): string {
  const home = game.homeTeamId === teamId;
  const where = home ? 'vs.' : 'at';
  if (!game.score) return `${where} ${opponent.school}`;
  const own = home ? game.score.home : game.score.away;
  const other = home ? game.score.away : game.score.home;
  const result = own > other ? 'W' : own < other ? 'L' : 'T';
  return `${where} ${opponent.school}, ${result} ${own}-${other}`;
}

function noteFor(parts: PlayerCardParts, rows: number): string | null {
  if (rows > 0) return null;
  if (!parts.config) return 'No stats for this sport yet';
  if (statGroup(parts.config, parts.player.position) === null)
    return 'Stats are not tracked for this position';
  if (!parts.line)
    return parts.scope === 'game' ? 'Did not play in this game' : 'No stats yet this season';
  return 'No stats available';
}

export function playerCardFromParts(parts: PlayerCardParts): PlayerCardData {
  const { player, team, scope } = parts;
  const count = Math.min(Math.max(parts.count ?? DEFAULT_STATS, 1), MAX_CARD_STATS);
  const stats = parts.config
    ? statRows(parts.config, player.position, scope, parts.line, count)
    : [];

  let caption = `${player.season} season`;
  let detail: string | null = null;
  if (scope === 'game') {
    if (!parts.game) throw new Error('A game card needs the game');
    caption = gameCaption(parts.game.game, team.id, parts.game.opponent);
    detail = formatWhen(parts.game.game.date, parts.timezone).date;
  }

  return {
    player: playerLookFromPlayer(player, team, parts.assetUrl),
    scope,
    caption,
    detail,
    stats,
    note: noteFor(parts, stats.length),
  };
}

/** The player, their team and the stats chosen for a card or a comparison. */
export type PickedStats = Pick<PlayerCardParts, 'player' | 'team' | 'scope' | 'line' | 'game'>;

/**
 * Finds a player and the stats a card should show: "season", "last" for the team's most recent
 * game with a box score, or a game id. Throws a message the control app can show.
 */
export function pickPlayerStats(ctx: ResolveContext, playerId: string, which: string): PickedStats {
  const player = playerFor(ctx, playerId);
  if (!player) throw new Error(`Player ${playerId} is not in the season data or the box scores`);
  const team = ctx.season.teams[player.teamId];
  if (!team) throw new Error(`Team ${player.teamId} is not in the season data`);

  if (which === 'season') {
    return { player, team, scope: 'season', line: playerSeasonStats(ctx, playerId) };
  }
  const found = playerGameStats(ctx, playerId, which);
  if (!found) throw new Error(`${player.displayName} has no box score for game "${which}"`);
  const opponentId =
    found.game.homeTeamId === team.id ? found.game.awayTeamId : found.game.homeTeamId;
  const opponent = ctx.season.teams[opponentId];
  if (!opponent) throw new Error(`Team ${opponentId} is not in the season data`);
  return { player, team, scope: 'game', line: found.line, game: { game: found.game, opponent } };
}

export interface PlayerCardInput {
  ctx: ResolveContext;
  playerId: string;
  /** "season", "last" for the team's most recent game with a box score, or a game id. */
  which: string;
  config: CardStatsConfig | null;
  count?: number;
  timezone: string;
  assetUrl?: AssetUrl;
}

export function playerCardFromContext(input: PlayerCardInput): PlayerCardData {
  return playerCardFromParts({
    ...pickPlayerStats(input.ctx, input.playerId, input.which),
    config: input.config,
    count: input.count,
    timezone: input.timezone,
    assetUrl: input.assetUrl,
  });
}
