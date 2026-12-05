import { z } from 'zod';

// Our own stable ids. They never change when a source changes its ids.
export const Id = z.string().min(1);

export const SPORTS = [
  'football',
  'mbb',
  'wbb',
  'baseball',
  'softball',
  'volleyball',
  'wsoccer',
] as const;
export const Sport = z.enum(SPORTS);
export type Sport = z.infer<typeof Sport>;

// "Missing is explicit": a field with no data is null, never an empty string.
// Use this instead of z.string().nullable() so "" fails validation.
export const Text = z.string().min(1);
export const NullableText = Text.nullable();

export const IsoDateTime = z.string().datetime();

// Where a value came from, shown on the Review screen.
export const Provenance = z.object({
  source: Text,
  fetchedAt: IsoDateTime,
});
export type Provenance = z.infer<typeof Provenance>;

export const SCHEMA_VERSION = 1 as const;
