import type { Leaders, Player, Sport, StatLine } from '@extra-point/schema';
import type { StatsConfig } from '../shared/stats-config.ts';

export const LEADER_ROWS = 10;

// The top players in each category the sport asks for, for the home team and for the conference.
// A player who has not played is left out, and so is a player below a category's qualifier
// (a 100 percent shooter on one attempt). Ties keep alphabetical order, so a rerun gives the
// same list.
export function buildLeaders(options: {
  sport: Sport;
  config: StatsConfig;
  categories: readonly string[];
  lines: readonly StatLine[];
  players: Readonly<Record<string, Player>>;
  homeTeamId: string;
  /** Whether a team is in the conference, so a non-conference opponent with stats is left out of the
   *  conference list. Omit it when everyone in `players` is a member. */
  inConference?: (teamId: string) => boolean;
  asOf: string;
}): { leaders: Leaders[]; unknown: string[] } {
  const { config, lines, players } = options;
  const leaders: Leaders[] = [];
  const unknown: string[] = [];

  for (const category of options.categories) {
    const def = config.leaders[category];
    if (!def) {
      unknown.push(category);
      continue;
    }
    const eligible = lines.flatMap((line) => {
      const player = players[line.subject.id];
      const value = line.stats[def.stat];
      if (!player || typeof value !== 'number') return [];
      const played = line.stats['gp'];
      if (typeof played === 'number' && played <= 0) return [];
      if (def.qualify) {
        const basis = line.stats[def.qualify.stat];
        if (typeof basis !== 'number' || basis < def.qualify.min) return [];
      }
      return [{ player, value }];
    });
    eligible.sort(
      (a, b) => b.value - a.value || a.player.displayName.localeCompare(b.player.displayName),
    );

    const top = (scope: Leaders['scope'], pool: typeof eligible) => {
      const rows = pool
        .slice(0, LEADER_ROWS)
        .map((e) => ({ subjectId: e.player.id, value: e.value }));
      if (rows.length > 0) {
        leaders.push({
          sport: options.sport,
          scope,
          category,
          rows,
          prov: { source: 'espn', fetchedAt: options.asOf },
        });
      }
    };
    top(
      'team',
      eligible.filter((e) => e.player.teamId === options.homeTeamId),
    );
    top(
      'conference',
      options.inConference
        ? eligible.filter((e) => options.inConference!(e.player.teamId))
        : eligible,
    );
  }
  return { leaders, unknown };
}
