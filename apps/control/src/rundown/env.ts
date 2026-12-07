import type { SeasonData, Snapshot, Sport } from '@extra-point/schema';
import type { AssetUrl, CardStatsConfig } from '@extra-point/templates/src/data.ts';

/** Everything an item needs to be turned into a graphic. */
export interface RundownEnv {
  /** Season data and snapshot with overrides already applied. */
  season: SeasonData;
  snapshot: Snapshot;
  timezone: string;
  assetUrl: AssetUrl;
  /** The show logo, for the corner bug. */
  showLogo: string;
  /** Sports in season: their label and stat config (null when the sport has no player stats). */
  sports: Readonly<Partial<Record<Sport, { label: string; config: CardStatsConfig | null }>>>;
}

export const homeTeamId = (env: RundownEnv) => env.season.meta.homeTeamId;
