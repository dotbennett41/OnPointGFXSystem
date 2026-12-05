import { z } from 'zod';

// The data shape for template 4. Self-contained on purpose: the control app builds it from
// schema entities, the stage and bridge only carry it, and the output page needs no season file.

const nullableText = z
  .string()
  .nullable()
  .default(null)
  .transform((s) => (s && s.trim() !== '' ? s.trim() : null));

const hex = z
  .string()
  .regex(/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/)
  .nullable()
  .default(null);

export const Side = z.object({
  /** School name, the first thing drawn. */
  name: z.string().min(1),
  shortName: nullableText,
  abbrev: z.string().min(1),
  logo: nullableText,
  logoOnDark: nullableText,
  colors: z.object({ primary: hex, secondary: hex }).default({ primary: null, secondary: null }),
  record: nullableText,
  score: z.number().int().nonnegative().nullable().default(null),
});
export type Side = z.infer<typeof Side>;

export const LineScore = z.object({
  labels: z.array(z.string()),
  away: z.array(z.number().int().nonnegative()),
  home: z.array(z.number().int().nonnegative()),
});
export type LineScore = z.infer<typeof LineScore>;

export const FinalScoreData = z.object({
  status: z.enum(['final', 'in_progress', 'scheduled', 'postponed', 'canceled']),
  /** "FINAL", "FINAL/OT", "POSTPONED". Worked out by the control app, so the template stays dumb. */
  statusLabel: z.string().min(1),
  away: Side,
  home: Side,
  lineScore: LineScore.nullable().default(null),
  /** Venue and date, or the start time of a game not played yet. */
  detail: nullableText,
  /** Typed by the producer. Never pulled from data. */
  headline: nullableText,
  /**
   * The team this show is about, normally WKU. If both teams have nearly the same color the
   * other team changes, so this team always keeps its own. Empty means the home team keeps.
   */
  featured: z.enum(['away', 'home']).nullable().default(null),
});
export type FinalScoreData = z.infer<typeof FinalScoreData>;
