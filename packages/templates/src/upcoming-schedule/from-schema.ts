import type { Game, Team, TeamRecord } from '@extra-point/schema';
import { formatWhen } from '../final-score/from-schema.ts';
import { teamLookFromTeam, winLoss, type AssetUrl } from '../shared/data.ts';
import { MAX_SCHEDULE_GAMES, type ScheduleData } from './data.ts';

// Turns a team's upcoming games from the snapshot into what template 6 prints. Runs in the
// control app.

export interface ScheduleInput {
  teamId: string;
  /** Games from the snapshot. The ones that are not yet played, for this team, are used. */
  games: readonly Game[];
  teams: Readonly<Record<string, Team>>;
  records: readonly TeamRecord[];
  sportLabel: string | null;
  /** How many games to show, 1 to 6. */
  count?: number;
  headline?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

export function scheduleFromGames(input: ScheduleInput): ScheduleData {
  const { teamId, teams } = input;
  const team = teams[teamId];
  if (!team) throw new Error(`Team ${teamId} is not in the season data`);
  const count = Math.min(Math.max(input.count ?? 5, 1), MAX_SCHEDULE_GAMES);

  const upcoming = input.games
    .filter(
      (g) =>
        (g.homeTeamId === teamId || g.awayTeamId === teamId) &&
        g.status === 'scheduled' &&
        teams[g.homeTeamId] &&
        teams[g.awayTeamId],
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .slice(0, count);

  return {
    team: teamLookFromTeam(team, input.assetUrl),
    sportLabel: input.sportLabel,
    games: upcoming.map((game) => {
      const home = game.homeTeamId === teamId;
      const opponentId = home ? game.awayTeamId : game.homeTeamId;
      const when = formatWhen(game.date, input.timezone);
      const record = input.records.find((r) => r.teamId === opponentId && r.sport === game.sport);
      return {
        date: when.date,
        time: game.timeTbd ? 'TBA' : when.time,
        site: home ? ('home' as const) : ('away' as const),
        opponent: teamLookFromTeam(teams[opponentId] as Team, input.assetUrl),
        record: record ? winLoss(record.overall) : null,
        tv: game.broadcast,
      };
    }),
    headline: input.headline?.trim() || null,
  };
}
