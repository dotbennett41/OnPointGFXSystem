import { manifests } from '@extra-point/templates/src/data.ts';
import type { QuickFix, Store } from '../state/index.ts';
import type { RundownEnv } from '../rundown/env.ts';
import type { RundownItem } from '../rundown/item.ts';
import { KINDS } from '../rundown/kinds.ts';
import { resolveItem, type ResolvedItem } from '../rundown/resolve.ts';

// A quick fix is a change the operator makes on the Live screen: typed text, a headline, or one data
// field. It is kept on this PC only and never travels with a published rundown. It is applied last,
// on top of the item as resolved, so a new snapshot or a new published version does not lose it
// until a version is accepted (which clears them, see load).
//
// A fix names its field as:
//   text.<name>   something the producer types for the item (name, title, headline, text, …)
//   data.<path>   one text value in the drawn data, by dotted path (home.name, rows.2.label)

export type LiveItem = ResolvedItem & {
  /** At least one quick fix is on this item. */
  fixed: boolean;
  /** Quick fixes that could not be applied (the data changed underneath them), in plain words. */
  ignored: string[];
};

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Fields a person would not retype by hand: pictures, colors, ids and addresses. */
const SKIP_KEY = /(logo|headshot|photo|color|primary|secondary|url|image|^id$|Id$)/i;
const SKIP_VALUE = /^(\.\.\/|https?:|data:|#[0-9a-f]{3,8}$)/i;

export interface DataField {
  /** Dotted path into the data. */
  path: string;
  /** For the picker, in words. */
  label: string;
  value: string;
}

/** The text values in a graphic's data that a quick fix may change. */
export function dataFields(data: unknown): DataField[] {
  const out: DataField[] = [];
  const walk = (node: unknown, path: string[]) => {
    if (typeof node === 'string') {
      const key = path.at(-1) ?? '';
      if (!SKIP_KEY.test(key) && !SKIP_VALUE.test(node) && node.trim() !== '')
        out.push({ path: path.join('.'), label: path.join(' › '), value: node });
      return;
    }
    if (Array.isArray(node)) node.forEach((v, i) => walk(v, [...path, String(i)]));
    else if (isObject(node)) for (const [k, v] of Object.entries(node)) walk(v, [...path, k]);
  };
  walk(data, []);
  return out;
}

function setAt(data: unknown, path: string[], value: string): boolean {
  let node: unknown = data;
  for (const key of path.slice(0, -1)) {
    node = Array.isArray(node) ? node[Number(key)] : isObject(node) ? node[key] : undefined;
    if (node === undefined || node === null) return false;
  }
  const last = path.at(-1);
  if (last === undefined) return false;
  if (Array.isArray(node)) {
    if (typeof node[Number(last)] !== 'string') return false;
    node[Number(last)] = value;
    return true;
  }
  if (isObject(node) && typeof node[last] === 'string') {
    node[last] = value;
    return true;
  }
  return false;
}

/** Resolve an item with this PC's quick fixes on it. */
export function resolveLive(
  item: RundownItem,
  env: RundownEnv,
  fixes: readonly QuickFix[],
): LiveItem {
  const mine = fixes.filter((f) => f.itemId === item.id);
  const textFixes = mine.filter((f) => f.field.startsWith('text.'));
  const dataFixes = mine.filter((f) => f.field.startsWith('data.'));
  const typed = { ...item.text };
  for (const fix of textFixes) typed[fix.field.slice('text.'.length)] = String(fix.value ?? '');
  const base = resolveItem({ ...item, text: typed }, env);
  const result: LiveItem = { ...base, fixed: mine.length > 0, ignored: [] };
  if (!base.graphic || dataFixes.length === 0) return result;

  const data = structuredClone(base.graphic.data) as unknown;
  const failed: string[] = [];
  for (const fix of dataFixes) {
    const path = fix.field.slice('data.'.length);
    if (typeof fix.value !== 'string' || !setAt(data, path.split('.'), fix.value))
      failed.push(path.split('.').join(' › '));
  }
  const kind = KINDS[item.template];
  const checked = kind?.dataSchema.safeParse(data);
  if (!checked?.success) {
    // The fixes together made the data unusable: keep the item as it was and say so.
    result.ignored = dataFixes.map((f) => f.field.slice('data.'.length).split('.').join(' › '));
  } else {
    result.graphic = { ...base.graphic, data: checked.data as typeof base.graphic.data };
    result.ignored = failed;
  }
  if (result.ignored.length > 0) {
    result.reasons = [
      ...result.reasons,
      {
        level: 'warning',
        text: `A quick fix could not be applied (${result.ignored.join(', ')}). The data it changed has moved on.`,
      },
    ];
    if (result.status === 'ready') result.status = 'warning';
  }
  return result;
}

/** The typed fields a producer can fix on an item: the manifest's editable list. */
export function typedFields(template: string): { field: string; label: string }[] {
  return (manifests[template]?.editable ?? []).map((e) => ({ field: e.field, label: e.label }));
}

/** Set (or replace) one quick fix. The same field on the same item keeps only the newest. */
export function setQuickFix(
  store: Store,
  itemId: string,
  field: string,
  value: string,
  options: { newId: () => string; now?: () => Date },
): void {
  store.update((doc) => {
    const next: QuickFix = {
      id: options.newId(),
      itemId,
      field,
      value,
      at: (options.now?.() ?? new Date()).toISOString(),
    };
    const at = doc.quickFixes.findIndex((f) => f.itemId === itemId && f.field === field);
    if (at >= 0) doc.quickFixes[at] = next;
    else doc.quickFixes.push(next);
  });
}

export function removeQuickFix(store: Store, itemId: string, field: string): void {
  store.update((doc) => {
    doc.quickFixes = doc.quickFixes.filter((f) => !(f.itemId === itemId && f.field === field));
  });
}

/** Drop every quick fix: what accepting a new published version does. */
export function clearQuickFixes(store: Store): void {
  store.update((doc) => {
    doc.quickFixes = [];
  });
}
