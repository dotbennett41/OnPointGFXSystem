import type { OverrideEntry } from '@extra-point/schema';
import type { Store } from '../state/index.ts';

// Reading and changing the override list in the state. Both scopes live in one list in the state, in
// the entry format of config/overrides.json, so exporting the permanent ones is a filter.

const same = (a: OverrideEntry, path: string, scope: OverrideEntry['scope'], week: string | null) =>
  a.path === path && a.scope === scope && (scope === 'permanent' || a.week === week);

/** Saves an edit. An edit to the same field and scope replaces the earlier one. */
export function setOverride(
  store: Store,
  edit: { path: string; value: unknown; scope: OverrideEntry['scope'] },
  week: string,
): void {
  const week_ = edit.scope === 'week' ? week : null;
  store.update((doc) => {
    doc.overrides = doc.overrides.filter((e) => !same(e, edit.path, edit.scope, week_));
    doc.overrides.push({ path: edit.path, value: edit.value, scope: edit.scope, week: week_ });
  });
}

export function removeOverride(
  store: Store,
  path: string,
  scope: OverrideEntry['scope'],
  week: string,
): boolean {
  const week_ = scope === 'week' ? week : null;
  const before = store.get().overrides.length;
  store.update((doc) => {
    doc.overrides = doc.overrides.filter((e) => !same(e, path, scope, week_));
  });
  return store.get().overrides.length < before;
}

/** The overrides that apply this week: every permanent one and this week's own. */
export function activeOverrides(entries: readonly OverrideEntry[], week: string): OverrideEntry[] {
  return entries.filter((e) => e.scope === 'permanent' || e.week === week);
}

/** Entries for other weeks stay in the file harmlessly; this removes them on request. */
export function pruneOldWeeks(store: Store, week: string): number {
  const before = store.get().overrides.length;
  store.update((doc) => {
    doc.overrides = doc.overrides.filter((e) => e.scope === 'permanent' || e.week === week);
  });
  return before - store.get().overrides.length;
}

export const isDataUrl = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith('data:');

export interface ExportedPhoto {
  /** `<entity id>.webp`, the name to commit under config/manual/headshots/. */
  fileName: string;
  mime: string;
  bytes: Uint8Array;
  /** The override path it came from, for the note that goes with it. */
  path: string;
}

export interface PermanentExport {
  /** The text of config/overrides.json. */
  json: string;
  /** Photos, which are files, not JSON: the entries that carry them are left out of `json`. */
  photos: ExportedPhoto[];
}

function decodeDataUrl(url: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
  if (!m) return null;
  const binary = atob(m[2]!);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return { mime: m[1]!, bytes };
}

const extension = (mime: string) =>
  mime === 'image/webp' ? 'webp' : (mime.split('/')[1] ?? 'bin');

/**
 * The permanent overrides in the config/overrides.json format, for the student lead to commit.
 * Sorted by path so the file changes only where an edit did. A photo cannot be JSON text: its entry
 * is left out and the image is returned as a file named after the entity.
 */
export function exportPermanent(entries: readonly OverrideEntry[]): PermanentExport {
  const permanent = entries
    .filter((e) => e.scope === 'permanent')
    .sort((a, b) => a.path.localeCompare(b.path));
  const photos: ExportedPhoto[] = [];
  const text: OverrideEntry[] = [];
  for (const entry of permanent) {
    if (isDataUrl(entry.value)) {
      const decoded = decodeDataUrl(entry.value);
      const id = entry.path.split('.')[1] ?? 'photo';
      if (decoded)
        photos.push({
          fileName: `${id}.${extension(decoded.mime)}`,
          mime: decoded.mime,
          bytes: decoded.bytes,
          path: entry.path,
        });
    } else {
      text.push(entry);
    }
  }
  return { json: JSON.stringify({ version: 1, entries: text }, null, 2) + '\n', photos };
}
