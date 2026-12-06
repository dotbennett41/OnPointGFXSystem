import type { Game, Team } from '@extra-point/schema';
import { formatWhen, statusLabel } from '../final-score/from-schema.ts';
import { teamLookFromTeam, type AssetUrl } from '../shared/data.ts';
import { MAX_GAMES, type AroundData, type AroundGame } from './data.ts';

// Turns a list of games from the snapshot into what template 5 prints. Runs in the control app.

export interface AroundInput {
  games: readonly Game[];
  teams: Readonly<Record<string, Team>>;
  homeTeamId: string;
  /** The conference's name, for the title. */
  title: string;
  sportLabel: string | null;
  headline?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

function status(game: Game, timezone: string): string {
  if (game.status !== 'scheduled') return statusLabel(game);
  const when = formatWhen(game.date, timezone);
  return `${when.date} · ${game.timeTbd ? 'TBA' : when.time}`;
}

export function aroundFromGames(input: AroundInput): AroundData {
  const { teams, homeTeamId } = input;
  const involvesHome = (g: Game) => g.homeTeamId === homeTeamId || g.awayTeamId === homeTeamId;
  const known = input.games.filter((g) => teams[g.homeTeamId] && teams[g.awayTeamId]);
  const sorted = [...known].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );

  // Too many games: keep the earliest, and always keep the home team's.
  let kept = sorted.slice(0, MAX_GAMES);
  const home = sorted.find(involvesHome);
  if (home && !kept.includes(home)) kept = [...kept.slice(0, MAX_GAMES - 1), home];

  const games: AroundGame[] = kept.map((game) => {
    const played = game.status === 'final' || game.status === 'in_progress';
    const score = played ? game.score : null;
    const decided = game.status === 'final' && score !== null && score.home !== score.away;
    const side = (teamId: string, points: number | null, winner: boolean) => ({
      team: teamLookFromTeam(teams[teamId] as Team, input.assetUrl),
      score: points,
      winner,
    });
    return {
      away: side(
        game.awayTeamId,
        score?.away ?? null,
        decided && (score?.away ?? 0) > (score?.home ?? 0),
      ),
      home: side(
        game.homeTeamId,
        score?.home ?? null,
        decided && (score?.home ?? 0) > (score?.away ?? 0),
      ),
      status: status(game, input.timezone),
      played: played && score !== null,
      highlight: involvesHome(game),
    };
  });

  return {
    title: input.title,
    sportLabel: input.sportLabel,
    games,
    headline: input.headline?.trim() || null,
  };
}
