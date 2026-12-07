import {
  applyOverrides,
  SeasonData,
  Snapshot,
  type OverrideEntry,
  type Overrides,
} from '@extra-point/schema';

// Overrides are edits keyed by an entity's id and a field path, kept apart from the data so the next
// weekly pull never touches them. This is where they meet the data: season entities (teams, players)
// and snapshot entities (games, guest players) each get their own entries, applied on top of a copy.
//
// Only these four roots are supported: every one is an object keyed by id, so a path always names
// one entity and one field. Arrays (standings rows, stat lines) are not editable here on purpose:
// a path with an index breaks when a pull reorders the rows.

export const SEASON_ROOTS = ['teams', 'players'] as const;
export const SNAPSHOT_ROOTS = ['games', 'guestPlayers'] as const;

const rootOf = (path: string) => path.split('.')[0] ?? '';
const isSeason = (e: OverrideEntry) => (SEASON_ROOTS as readonly string[]).includes(rootOf(e.path));
const isSnapshot = (e: OverrideEntry) =>
  (SNAPSHOT_ROOTS as readonly string[]).includes(rootOf(e.path));

const wrap = (entries: OverrideEntry[]): Overrides => ({ version: 1, entries });

export interface Applied {
  season: SeasonData;
  snapshot: Snapshot;
  /** Paths that did not apply, with the reason, for the Review screen to show. */
  skipped: { path: string; reason: string }[];
  /** How many entries changed something. */
  applied: number;
}

/** The season data and snapshot with this week's and the permanent overrides applied. */
export function applyAll(
  season: SeasonData,
  snapshot: Snapshot,
  entries: readonly OverrideEntry[],
  week: string,
): Applied {
  const skipped: Applied['skipped'] = [];
  const relevant = entries.filter((e) => e.scope === 'permanent' || e.week === week);
  for (const e of relevant) {
    if (!isSeason(e) && !isSnapshot(e))
      skipped.push({ path: e.path, reason: `“${rootOf(e.path)}” cannot be overridden` });
  }
  const a = applyOverrides(season, wrap(relevant.filter(isSeason)), week);
  const b = applyOverrides(snapshot, wrap(relevant.filter(isSnapshot)), week);
  for (const path of [...a.skipped, ...b.skipped])
    skipped.push({ path, reason: 'that field is not in the data this week' });
  return {
    season: a.result,
    snapshot: b.result,
    skipped,
    applied: relevant.length - skipped.length,
  };
}

export type Check = { ok: true } | { ok: false; error: string };

/**
 * Whether one edit would leave the data valid, before it is saved. The edit is applied to a copy and
 * the copy is parsed by the schema, so a name that is not text, or a null in a field that cannot be
 * missing, is refused with the schema's own message.
 */
export function checkOverride(season: SeasonData, snapshot: Snapshot, entry: OverrideEntry): Check {
  if (!isSeason(entry) && !isSnapshot(entry))
    return { ok: false, error: `“${rootOf(entry.path)}” cannot be overridden.` };
  const week = entry.week ?? '';
  const result = applyAll(season, snapshot, [entry], week);
  if (result.skipped.length > 0) return { ok: false, error: 'That field does not exist.' };
  const parsed = isSeason(entry)
    ? SeasonData.safeParse(result.season)
    : Snapshot.safeParse(result.snapshot);
  if (parsed.success) return { ok: true };
  const issue =
    parsed.error.issues.find((i) => i.path.join('.') === entry.path) ?? parsed.error.issues[0];
  return { ok: false, error: `That value does not fit: ${issue?.message ?? 'invalid'}.` };
}

/** A URL a template can load. A photo kept in the state is a data URL, which passes through as is. */
export function makeAssetUrl(base: string): (path: string) => string {
  return (path) => (path.startsWith('data:') ? path : `${base}${path}`);
}
