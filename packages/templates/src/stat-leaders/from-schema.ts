import type { Player, ResolveContext, Team } from '@extra-point/schema';
import { leadersFor, playerFor } from '@extra-point/schema';
import { playerLookFromPlayer, type AssetUrl } from '../shared/data.ts';
import { formatStat, type CardStatsConfig, type StatDef } from '../shared/stats.ts';
import { MAX_LEADERS, type LeaderRow, type LeadersData } from './data.ts';

// Turns a leaders list into what template 10 prints. Runs in the control app. Two layers:
// leadersFromParts takes the players already chosen, and leadersFromSnapshot reads them from a
// snapshot's leaders list.

export interface LeaderEntry {
  player: Player;
  team: Team;
  /** The raw number, best first. */
  value: number | string;
}

export interface LeadersParts {
  title: string;
  stat: StatDef;
  /** In rank order. */
  entries: readonly LeaderEntry[];
  subtitle?: string | null;
  showTeam?: boolean;
  /** How many rows, 1 to 5. */
  count?: number;
  headline?: string | null;
  assetUrl?: AssetUrl;
}

export function leadersFromParts(parts: LeadersParts): LeadersData {
  const count = Math.min(Math.max(parts.count ?? MAX_LEADERS, 1), MAX_LEADERS);
  const rows: LeaderRow[] = [];
  let rank = 0;
  let previous: number | string | null = null;
  for (const [i, entry] of parts.entries.entries()) {
    const value = formatStat(parts.stat, entry.value);
    if (value === null) continue;
    // Equal values share a rank, and the next rank skips, as in a standings table.
    if (entry.value !== previous) rank = i + 1;
    previous = entry.value;
    rows.push({
      rank: String(rank),
      player: playerLookFromPlayer(entry.player, entry.team, parts.assetUrl),
      value,
    });
  }
  if (rows.length === 0) throw new Error(`The "${parts.title}" leaders list has nobody in it`);

  // A tie is marked on every row that shares the rank.
  const tied = new Set(rows.map((r) => r.rank).filter((r, i, all) => all.indexOf(r) !== i));
  return {
    title: parts.title,
    subtitle: parts.subtitle ?? null,
    showTeam: parts.showTeam ?? false,
    rows: rows.slice(0, count).map((r) => (tied.has(r.rank) ? { ...r, rank: `T${r.rank}` } : r)),
    headline: parts.headline?.trim() || null,
  };
}

export interface LeadersInput {
  ctx: ResolveContext;
  sport: string;
  /** A key of `leaders` in config/stats/<sport>.json, such as "ppg". */
  category: string;
  scope: 'team' | 'conference' | 'national';
  config: CardStatsConfig | null;
  count?: number;
  sportLabel: string | null;
  headline?: string | null;
  assetUrl?: AssetUrl;
}

export function leadersFromSnapshot(input: LeadersInput): LeadersData {
  const { ctx, config } = input;
  const def = config?.leaders?.[input.category];
  const stat = def && config ? config.stats[def.stat] : undefined;
  if (!config || !def || !stat)
    throw new Error(`There is no leader list "${input.category}" for ${input.sport}`);
  const list = leadersFor(ctx, input.sport, input.category, input.scope);
  if (!list) throw new Error(`The snapshot has no ${input.scope} leaders for "${input.category}"`);

  // A player or a team the data does not have is skipped, and the list runs on.
  const entries: LeaderEntry[] = list.rows.flatMap((row) => {
    const player = playerFor(ctx, row.subjectId);
    const team = player ? ctx.season.teams[player.teamId] : undefined;
    return player && team ? [{ player, team, value: row.value }] : [];
  });

  const home = ctx.season.teams[ctx.snapshot.meta.homeTeamId];
  const scopeLabel =
    input.scope === 'team'
      ? home?.school
      : input.scope === 'conference'
        ? home?.conference
        : 'National';
  return leadersFromParts({
    title: def.label,
    stat,
    entries,
    subtitle: [scopeLabel, input.sportLabel].filter(Boolean).join(' · ') || null,
    showTeam: input.scope !== 'team',
    count: input.count,
    headline: input.headline,
    assetUrl: input.assetUrl,
  });
}
