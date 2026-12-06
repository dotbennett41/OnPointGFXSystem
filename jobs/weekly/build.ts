import type {
  Game,
  SeasonData,
  Snapshot,
  Standings,
  TeamRecord,
  WinLoss,
} from '@extra-point/schema';

// Keeps the home team's recent finals and next games. Other teams' games are already limited
// to the scoreboard window, so they pass through untouched.
export function trimGames(
  games: Readonly<Record<string, Game>>,
  homeTeamId: string,
  pastGames: number,
  upcomingGames: number,
): Record<string, Game> {
  const involvesHome = (g: Game) => g.homeTeamId === homeTeamId || g.awayTeamId === homeTeamId;
  const byDate = (a: Game, b: Game) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
  const home = Object.values(games).filter(involvesHome).sort(byDate);
  const finals = home.filter((g) => g.status === 'final').slice(-pastGames);
  const rest = home.filter((g) => g.status !== 'final').slice(0, upcomingGames);
  const keep = new Set([...finals, ...rest].map((g) => g.id));
  return Object.fromEntries(
    Object.entries(games).filter(([id, g]) => !involvesHome(g) || keep.has(id)),
  );
}

const pct = (r: WinLoss | null) => {
  if (!r) return 0;
  const played = r.wins + r.losses + (r.ties ?? 0);
  return played === 0 ? 0 : (r.wins + (r.ties ?? 0) / 2) / played;
};

type RankInput = { teamId: string; overall: WinLoss; conference: WinLoss | null };

// Conference standings from each member's records: conference winning percentage first, then
// overall. Teams that tie share a rank. Returns null when there are no rows.
export function rankStandings(options: {
  sport: Standings['sport'];
  conference: string;
  rows: readonly RankInput[];
  asOf: string;
  source: string;
}): Standings | null {
  const rows = [...options.rows];
  if (rows.length === 0) return null;
  const better = (a: RankInput, b: RankInput) =>
    pct(a.conference) > pct(b.conference) ||
    (pct(a.conference) === pct(b.conference) && pct(a.overall) > pct(b.overall));
  rows.sort(
    (a, b) =>
      pct(b.conference) - pct(a.conference) ||
      pct(b.overall) - pct(a.overall) ||
      a.teamId.localeCompare(b.teamId),
  );
  return {
    sport: options.sport,
    conference: options.conference,
    asOf: options.asOf,
    rows: rows.map((row) => ({
      teamId: row.teamId,
      overall: row.overall,
      conference: row.conference,
      rank: 1 + rows.filter((other) => better(other, row)).length,
      gamesBack: null,
      points: null,
    })),
    prov: { source: options.source, fetchedAt: options.asOf },
  };
}

// Conference standings worked out from ESPN's team records. Null when no member has a
// conference record. With by 'overall' the members' overall records are used instead and the
// conference record stays empty, for a sport whose team pages carry none.
export function buildStandings(options: {
  sport: Standings['sport'];
  conference: string;
  season: SeasonData;
  records: readonly TeamRecord[];
  asOf: string;
  by?: 'conference' | 'overall';
}): Standings | null {
  const members = new Set(
    Object.values(options.season.teams)
      .filter((t) => t.conference === options.conference)
      .map((t) => t.id),
  );
  const byOverall = options.by === 'overall';
  const rows = options.records
    .filter((r) => members.has(r.teamId) && (byOverall || r.conference !== null))
    .map((r) => ({
      teamId: r.teamId,
      overall: r.overall,
      conference: byOverall ? null : (r.conference as WinLoss),
    }));
  return rankStandings({
    sport: options.sport,
    conference: options.conference,
    rows,
    asOf: options.asOf,
    source: 'espn',
  });
}

export type SnapshotParts = Omit<Snapshot, 'meta'>;
