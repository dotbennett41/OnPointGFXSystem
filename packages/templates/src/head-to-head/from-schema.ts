import type { ResolveContext } from '@extra-point/schema';
import { formatWhen } from '../final-score/from-schema.ts';
import { playerLookFromPlayer, type AssetUrl } from '../shared/data.ts';
import {
  cardKeys,
  formatStat,
  statGroup,
  type CardStatsConfig,
  type StatDef,
} from '../shared/stats.ts';
import { gameCaption, pickPlayerStats, type PickedStats } from '../player-card/from-schema.ts';
import { MAX_H2H_ROWS, type H2HRow, type H2HSide, type HeadToHeadData } from './data.ts';

// Turns two players and a choice of stats for each into what Head to head prints. Runs in the
// control app. Only stats both players have are shown. The graphic cannot be built when the two
// are in different sports, are compared by different measures (a season against a game), or have
// no stat in common, so a bad pairing is stopped here and never reaches the screen.

export interface HeadToHeadParts {
  left: PickedStats;
  right: PickedStats;
  config: CardStatsConfig;
  /** How many rows, 1 to 6. */
  count?: number;
  sportLabel?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

const numeric = (def: StatDef, raw: number | string | null | undefined): number | null => {
  if (def.format === 'text' || raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
};

function side(p: PickedStats, timezone: string, assetUrl?: AssetUrl): H2HSide {
  const season = `${p.player.season} season`;
  return {
    player: playerLookFromPlayer(p.player, p.team, assetUrl),
    caption: p.game ? gameCaption(p.game.game, p.team.id, p.game.opponent) : season,
    detail: p.game ? formatWhen(p.game.game.date, timezone).date : null,
  };
}

export function headToHeadFromParts(parts: HeadToHeadParts): HeadToHeadData {
  const { left, right, config } = parts;
  const names = `${left.player.displayName} and ${right.player.displayName}`;
  if (left.player.sport !== right.player.sport)
    throw new Error(`${names} play different sports, so there is nothing to compare`);
  if (left.scope !== right.scope)
    throw new Error(`Compare a season with a season, or a game with a game (${names})`);
  for (const p of [left, right]) {
    if (!p.line)
      throw new Error(
        `${p.player.displayName} has no stats ${p.scope === 'game' ? 'for that game' : 'this season'}`,
      );
  }

  const scope = left.scope;
  const defs = scope === 'season' ? config.stats : config.gameStats;
  const rightKeys = new Set(cardKeys(config, statGroup(config, right.player.position), scope));
  const count = Math.min(Math.max(parts.count ?? MAX_H2H_ROWS, 1), MAX_H2H_ROWS);

  // The left player's key stats in priority order, kept when the right player has them too.
  const rows: H2HRow[] = [];
  for (const key of cardKeys(config, statGroup(config, left.player.position), scope)) {
    const def = defs[key];
    if (!def || !rightKeys.has(key)) continue;
    const a = left.line?.stats[key];
    const b = right.line?.stats[key];
    const leftText = formatStat(def, a);
    const rightText = formatStat(def, b);
    if (leftText === null || rightText === null) continue;

    const x = numeric(def, a);
    const y = numeric(def, b);
    let better: H2HRow['better'] = null;
    if (x !== null && y !== null && x !== y) {
      const leftWins = def.better === 'low' ? x < y : x > y;
      better = leftWins ? 'left' : 'right';
    }
    rows.push({ label: def.short, left: leftText, right: rightText, better });
    if (rows.length === count) break;
  }
  if (rows.length === 0) throw new Error(`${names} have no stats in common`);

  return {
    left: side(left, parts.timezone, parts.assetUrl),
    right: side(right, parts.timezone, parts.assetUrl),
    rows,
    sportLabel: parts.sportLabel ?? null,
  };
}

export interface HeadToHeadInput {
  ctx: ResolveContext;
  /** `which` is "season", "last", or a game id, as on the Player card. */
  left: { playerId: string; which: string };
  right: { playerId: string; which: string };
  config: CardStatsConfig | null;
  count?: number;
  sportLabel?: string | null;
  timezone: string;
  assetUrl?: AssetUrl;
}

export function headToHeadFromContext(input: HeadToHeadInput): HeadToHeadData {
  if (!input.config)
    throw new Error('There are no stats for this sport yet, so nothing to compare');
  return headToHeadFromParts({
    left: pickPlayerStats(input.ctx, input.left.playerId, input.left.which),
    right: pickPlayerStats(input.ctx, input.right.playerId, input.right.which),
    config: input.config,
    count: input.count,
    sportLabel: input.sportLabel,
    timezone: input.timezone,
    assetUrl: input.assetUrl,
  });
}
