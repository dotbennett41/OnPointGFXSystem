import type { Sport } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import footballStats from '../../../../config/stats/football.json' with { type: 'json' };
import mbbStats from '../../../../config/stats/mbb.json' with { type: 'json' };
import wbbStats from '../../../../config/stats/wbb.json' with { type: 'json' };
import scope from '../../../../config/scope.json' with { type: 'json' };
import type { RundownEnv } from './env.ts';

// The sports the app knows: their label (config/scope.json) and, where there are player stats,
// the stat config (config/stats/<sport>.json). Bundled with the app, so it works offline.

const STATS: Partial<Record<Sport, CardStatsConfig>> = {
  mbb: mbbStats as unknown as CardStatsConfig,
  wbb: wbbStats as unknown as CardStatsConfig,
  football: footballStats as unknown as CardStatsConfig,
};

export function sportsFromConfig(): RundownEnv['sports'] {
  const out: Partial<Record<Sport, { label: string; config: CardStatsConfig | null }>> = {};
  for (const [sport, info] of Object.entries(scope.sports as Record<string, { label: string }>))
    out[sport as Sport] = { label: info.label, config: STATS[sport as Sport] ?? null };
  return out;
}
