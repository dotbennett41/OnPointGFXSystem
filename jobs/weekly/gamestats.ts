import type { Game, Player, Sport, StatLine } from '@extra-point/schema';
import { fetchBoxScore, mapBoxScore } from '../adapters/espn/boxscore.ts';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import { boxScoreUrl } from '../adapters/espn/endpoints.ts';
import type { Client } from '../adapters/shared/http.ts';
import type { StatsConfig } from '../shared/stats-config.ts';

// Which finished games get a box score: WKU's most recent ones, and each conference team's latest.
// A box score has both teams, so one request also covers that game's opponent. Only games already
// in the snapshot are chosen, because a card names its game and the app must be able to find it.
export function pickBoxScoreGames(options: {
  games: Readonly<Record<string, Game>>;
  homeTeamId: string;
  conferenceTeamIds: ReadonlySet<string>;
  count: number;
}): string[] {
  if (options.count <= 0) return [];
  const finals = Object.values(options.games)
    .filter((g) => g.status === 'final')
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const picked = new Set<string>();
  const involves = (g: Game, id: string) => g.homeTeamId === id || g.awayTeamId === id;

  for (const game of finals
    .filter((g) => involves(g, options.homeTeamId))
    .slice(0, options.count)) {
    picked.add(game.id);
  }
  for (const team of options.conferenceTeamIds) {
    if (team === options.homeTeamId) continue;
    const latest = finals.find((g) => involves(g, team));
    if (latest) picked.add(latest.id);
  }
  // Newest first, so a failure part way leaves the most useful games.
  return finals.filter((g) => picked.has(g.id)).map((g) => g.id);
}

export interface GameStatsProblem {
  code: 'game_stats_failed' | 'game_stats_empty' | 'game_stats_mismatch' | 'game_stats_unmapped';
  message: string;
  entity: string;
}

export interface GameStatsResult {
  lines: StatLine[];
  guests: Record<string, Player>;
  /** Games whose box score was read and had players. */
  read: number;
  problems: GameStatsProblem[];
}

// A basketball box score's points have to add up to the final score. If they do not, a column was
// read wrong or ESPN has not finished the game, and a Player card would print a wrong number.
function pointsProblem(
  game: Game,
  lines: readonly StatLine[],
  config: StatsConfig,
  teamNames: (id: string) => string,
): string | null {
  if (!config.gameStats['pts'] || !game.score) return null;
  const total = (teamId: string) =>
    lines
      .filter((l) => l.subject.id.startsWith(`${teamId}-`))
      .reduce((n, l) => n + (typeof l.stats['pts'] === 'number' ? l.stats['pts'] : 0), 0);
  const home = total(game.homeTeamId);
  const away = total(game.awayTeamId);
  if (home === game.score.home && away === game.score.away) return null;
  return `${teamNames(game.awayTeamId)} at ${teamNames(game.homeTeamId)}: the players' points add up to ${away}-${home}, but the score is ${game.score.away}-${game.score.home}`;
}

// Fetches and reads one box score per game. A game that fails is a problem and the rest continue.
export async function collectGameStats(
  client: Client,
  options: {
    sport: Sport & EspnSport;
    season: string;
    gameIds: readonly string[];
    games: Readonly<Record<string, Game>>;
    eventIds: Readonly<Record<string, string>>;
    /** ESPN team id to our team id. */
    crosswalk: Readonly<Record<string, string>>;
    config: StatsConfig;
    knownPlayers: Readonly<Record<string, Player>>;
    teamName: (id: string) => string;
    fetchedAt: string;
  },
): Promise<GameStatsResult> {
  const result: GameStatsResult = { lines: [], guests: {}, read: 0, problems: [] };
  for (const gameId of options.gameIds) {
    const game = options.games[gameId];
    const eventId = options.eventIds[gameId];
    if (!game || !eventId) continue;
    const endpoint = boxScoreUrl(options.sport, eventId);
    try {
      const mapped = mapBoxScore(
        await fetchBoxScore(client, options.sport, eventId),
        {
          sport: options.sport,
          season: options.season,
          gameId,
          crosswalk: options.crosswalk,
          config: options.config,
          knownPlayers: options.knownPlayers,
          fetchedAt: options.fetchedAt,
        },
        endpoint,
      );
      for (const message of mapped.warnings) {
        result.problems.push({ code: 'game_stats_unmapped', message, entity: `games.${gameId}` });
      }
      if (mapped.lines.length === 0) {
        result.problems.push({
          code: 'game_stats_empty',
          message: `${options.teamName(game.awayTeamId)} at ${options.teamName(game.homeTeamId)} has no box score yet`,
          entity: `games.${gameId}`,
        });
        continue;
      }
      const mismatch = pointsProblem(game, mapped.lines, options.config, options.teamName);
      if (mismatch) {
        result.problems.push({
          code: 'game_stats_mismatch',
          message: mismatch,
          entity: `games.${gameId}`,
        });
      }
      result.read++;
      result.lines.push(...mapped.lines);
      Object.assign(result.guests, mapped.guests);
    } catch (error) {
      result.problems.push({
        code: 'game_stats_failed',
        message: `Box score for ${options.teamName(game.awayTeamId)} at ${options.teamName(game.homeTeamId)} failed: ${(error as Error).message}`,
        entity: `games.${gameId}`,
      });
    }
  }
  return result;
}
