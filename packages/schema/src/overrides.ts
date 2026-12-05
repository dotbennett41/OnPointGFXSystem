import { z } from 'zod';
import { SCHEMA_VERSION, Text } from './common.js';

// One edit, keyed by entity id and field path, for example
// "players.wku-mbb-0012.displayName". Applied on top of the data at load time.
export const OverrideEntry = z.object({
  path: Text,
  // null is a valid override: it means "show as missing".
  value: z.unknown(),
  scope: z.enum(['week', 'permanent']),
  // Required for scope "week", for example "2027-W06".
  week: z.string().nullable(),
});
export type OverrideEntry = z.infer<typeof OverrideEntry>;

export const Overrides = z.object({
  version: z.literal(SCHEMA_VERSION),
  entries: z.array(OverrideEntry),
});
export type Overrides = z.infer<typeof Overrides>;

const BLOCKED = new Set(['__proto__', 'constructor', 'prototype']);

// Returns a deep copy of data with the overrides that apply to this week set at their paths.
// Paths that do not exist are skipped and returned, so the Review screen can warn about them.
export function applyOverrides<T extends object>(
  data: T,
  overrides: Overrides,
  week: string,
): { result: T; skipped: string[] } {
  const result = structuredClone(data);
  const skipped: string[] = [];
  for (const entry of overrides.entries) {
    if (entry.scope === 'week' && entry.week !== week) continue;
    const parts = entry.path.split('.');
    if (parts.some((p) => BLOCKED.has(p))) {
      skipped.push(entry.path);
      continue;
    }
    let node: unknown = result;
    for (const part of parts.slice(0, -1)) {
      node = isObject(node) ? node[part] : undefined;
    }
    const last = parts[parts.length - 1];
    if (isObject(node) && last !== undefined && last in node) {
      node[last] = entry.value;
    } else {
      skipped.push(entry.path);
    }
  }
  return { result, skipped };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
