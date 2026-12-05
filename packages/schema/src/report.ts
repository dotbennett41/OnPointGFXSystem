import { z } from 'zod';
import { IsoDateTime, NullableText, SCHEMA_VERSION, Sport, Text } from './common.ts';

// The data report: what is missing or suspicious, so the producer can fix it before air.
// An error blocks a graphic. A warning is worth a look.
export const Issue = z.object({
  severity: z.enum(['error', 'warning']),
  code: Text,
  message: Text,
  sport: Sport.nullable(),
  // The entity to open from the Fix button, for example "players.wku-mbb-5460050".
  entity: NullableText,
});
export type Issue = z.infer<typeof Issue>;

export const Report = z.object({
  kind: z.enum(['weekly', 'season']),
  generatedAt: IsoDateTime,
  week: NullableText,
  season: NullableText,
  issues: z.array(Issue),
  // Plain facts that are not problems, for example which teams a run added.
  notes: z.array(Text),
});
export type Report = z.infer<typeof Report>;

export function countIssues(issues: readonly Issue[]): { errors: number; warnings: number } {
  return {
    errors: issues.filter((i) => i.severity === 'error').length,
    warnings: issues.filter((i) => i.severity === 'warning').length,
  };
}

// data/latest.json: the one small file the app loads first. It points at the newest snapshot.
export const Manifest = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  generatedAt: IsoDateTime,
  week: Text,
  snapshot: Text,
  report: Text,
  seasonData: Text,
  errors: z.number().int().nonnegative(),
  warnings: z.number().int().nonnegative(),
});
export type Manifest = z.infer<typeof Manifest>;

// data/last-run.json: how the most recent weekly run went. If it failed, the app opens the
// previous snapshot and shows this message in a banner.
export const RunStatus = z.object({
  ranAt: IsoDateTime,
  ok: z.boolean(),
  week: NullableText,
  errors: z.number().int().nonnegative(),
  warnings: z.number().int().nonnegative(),
  message: Text,
});
export type RunStatus = z.infer<typeof RunStatus>;
