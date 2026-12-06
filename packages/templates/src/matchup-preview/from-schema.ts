import type { Game, Player, ResolveContext, Team, TeamRecord } from '@extra-point/schema';
import { leadersFor, playerFor } from '@extra-point/schema';
import { formatWhen } from '../final-score/from-schema.ts';
import { shortPerson } from '../dom.ts';
import { teamLookFromTeam, winLoss, type AssetUrl } from '../shared/data.ts';
import { formatStat, type CardStatsConfig } from '../shared/stats.ts';
import { MAX_MATCHUP_ROWS, type MatchupData, type MatchupRow } from './data.ts';

// Turns a game that has not been played, and what the snapshot knows about both teams, into what
// template 8 prints. Runs in the control app.
//
// The comparisons come from what the weekly pull has: team records (conference, home and road,
// streak) and each team's leader in the sport's first leader list. A comparison either team does
// not have is dropped, never half drawn. There are no team-level stat lines to compare yet.

/** A team's best player in a stat, for the "leader" row. */
export interface TeamLeader {
  player: Player;
  /** "PPG": the stat's short name. */
  stat: string;
  value: string;
}

export interface MatchupSideParts {
  team: Team;
  record: TeamRecord | null;
  leader: TeamLeader | null;
}

export interface MatchupParts {
  game: Game;
  away: MatchupSideParts;
  home: MatchupSideParts;
  sportLabel: string | null;
  headline?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

const wl = (w: TeamRecord['overall'] | null | undefined): string | null => (w ? winLoss(w) : null);
const present = (a: string | null, b: string | null) => (a !== null && b !== null ? [a, b] : null);

function rowsFor(away: MatchupSideParts, home: MatchupSideParts): MatchupRow[] {
  const candidates: Array<[string, string[] | null]> = [
    ['CONFERENCE', present(wl(away.record?.conference), wl(home.record?.conference))],
    // Each team's record where this game is played: the visitor on the road, the host at home.
    ['ROAD / HOME', present(wl(away.record?.away), wl(home.record?.home))],
    ['STREAK', present(away.record?.streak ?? null, home.record?.streak ?? null)],
  ];
  const rows: MatchupRow[] = [];
  for (const [label, pair] of candidates)
    if (pair) rows.push({ label, away: pair[0]!, home: pair[1]! });
  if (away.leader && home.leader && away.leader.stat === home.leader.stat) {
    const text = (l: TeamLeader) => `${shortPerson(l.player.displayName)} ${l.value}`;
    rows.push({
      label: `${away.leader.stat} LEADER`,
      away: text(away.leader),
      home: text(home.leader),
    });
  }
  return rows.slice(0, MAX_MATCHUP_ROWS);
}

export function matchupFromParts(parts: MatchupParts): MatchupData {
  const { game, away, home } = parts;
  const when = formatWhen(game.date, parts.timezone);
  const side = (s: MatchupSideParts) => ({
    team: teamLookFromTeam(s.team, parts.assetUrl),
    record: wl(s.record?.overall),
  });
  return {
    away: side(away),
    home: side(home),
    rows: rowsFor(away, home),
    date: when.date,
    time: game.timeTbd ? 'TBA' : when.time,
    venue: game.venue,
    tv: game.broadcast,
    sportLabel: parts.sportLabel,
    headline: parts.headline?.trim() || null,
  };
}

/** The team's top player in the sport's first leader list, from the team, conference or national list. */
export function teamLeader(
  ctx: ResolveContext,
  config: CardStatsConfig | null,
  teamId: string,
  sport: string,
): TeamLeader | null {
  const first = config?.leaders ? Object.entries(config.leaders)[0] : undefined;
  if (!config || !first) return null;
  const [category, def] = first;
  const stat = config.stats[def.stat];
  if (!stat) return null;
  for (const scope of ['team', 'conference', 'national'] as const) {
    for (const row of leadersFor(ctx, sport, category, scope)?.rows ?? []) {
      const player = playerFor(ctx, row.subjectId);
      const value = formatStat(stat, row.value);
      if (player?.teamId === teamId && value !== null) return { player, stat: stat.short, value };
    }
  }
  return null;
}

export interface MatchupInput {
  ctx: ResolveContext;
  gameId: string;
  config: CardStatsConfig | null;
  sportLabel: string | null;
  headline?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

export function matchupFromContext(input: MatchupInput): MatchupData {
  const { ctx } = input;
  const game = ctx.snapshot.games[input.gameId];
  if (!game) throw new Error(`Game ${input.gameId} is not in the snapshot`);
  if (game.status !== 'scheduled' && game.status !== 'postponed')
    throw new Error('A matchup preview is for a game that has not been played');
  const side = (teamId: string): MatchupSideParts => {
    const team = ctx.season.teams[teamId];
    if (!team) throw new Error(`Team ${teamId} is not in the season data`);
    return {
      team,
      record:
        ctx.snapshot.records.find((r) => r.teamId === teamId && r.sport === game.sport) ?? null,
      leader: teamLeader(ctx, input.config, teamId, game.sport),
    };
  };
  return matchupFromParts({
    game,
    away: side(game.awayTeamId),
    home: side(game.homeTeamId),
    sportLabel: input.sportLabel,
    headline: input.headline,
    timezone: input.timezone,
    assetUrl: input.assetUrl,
  });
}
