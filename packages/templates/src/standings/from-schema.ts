import type { Sport, Standings, Team } from '@extra-point/schema';
import { teamLookFromTeam, winLoss, type AssetUrl } from '../shared/data.ts';
import { MAX_ROWS, type StandingsData, type StandingsRow } from './data.ts';

// Turns a conference table from the snapshot into what template 7 prints. Runs in the control app.

export interface StandingsInput {
  standings: Standings;
  teams: Readonly<Record<string, Team>>;
  homeTeamId: string;
  sportLabel: string | null;
  /** Typed by the producer. */
  headline?: string | null;
  assetUrl?: AssetUrl;
}

// Baseball and softball print games back, soccer and volleyball print points. The labels live
// here, not in config/stats, because they belong to the table and not to a player stat.
const EXTRA: Partial<Record<Sport, { label: string; key: 'gamesBack' | 'points' }>> = {
  baseball: { label: 'GB', key: 'gamesBack' },
  softball: { label: 'GB', key: 'gamesBack' },
  wsoccer: { label: 'PTS', key: 'points' },
  volleyball: { label: 'PTS', key: 'points' },
};

const numberText = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function standingsFromTable(input: StandingsInput): StandingsData {
  const { standings, teams, homeTeamId } = input;
  const assetUrl = input.assetUrl;
  const extra = EXTRA[standings.sport];
  const hasExtra = extra ? standings.rows.some((r) => r[extra.key] !== null) : false;

  const ranks = new Map<number, number>();
  for (const row of standings.rows) ranks.set(row.rank, (ranks.get(row.rank) ?? 0) + 1);

  // Too many rows: keep the top ones, and always keep the home team's.
  const sorted = [...standings.rows].sort((a, b) => a.rank - b.rank);
  let kept = sorted.slice(0, MAX_ROWS);
  const home = sorted.find((r) => r.teamId === homeTeamId);
  if (home && !kept.includes(home)) kept = [...kept.slice(0, MAX_ROWS - 1), home];

  const rows: StandingsRow[] = kept.flatMap((row) => {
    const team = teams[row.teamId];
    if (!team) return [];
    return [
      {
        rank: (ranks.get(row.rank) ?? 1) > 1 ? `T${row.rank}` : String(row.rank),
        team: teamLookFromTeam(team, assetUrl),
        conference: row.conference ? winLoss(row.conference) : null,
        overall: winLoss(row.overall),
        extra:
          hasExtra && extra && row[extra.key] !== null
            ? // The leader is 0 games back, which is printed as a dash.
              extra.key === 'gamesBack' && row.gamesBack === 0
              ? '-'
              : numberText(row[extra.key] ?? 0)
            : null,
        highlight: row.teamId === homeTeamId,
      },
    ];
  });

  const noConferenceRecords = standings.rows.every((r) => r.conference === null);
  return {
    title: standings.conference,
    sportLabel: input.sportLabel,
    extraLabel: hasExtra && extra ? extra.label : null,
    rows,
    note: noConferenceRecords ? 'Ordered by overall record' : null,
    headline: input.headline?.trim() || null,
  };
}
