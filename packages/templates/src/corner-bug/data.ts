import { z } from 'zod';
import { nullableText } from '../shared/data.ts';

// Template 1: the show's logo in the corner, and an optional segment label beside it.

export const CornerBugData = z.object({
  /** Printed when there is no logo, or it fails to load. */
  showName: z
    .string()
    .default('The Extra Point')
    .transform((s) => s.trim())
    .pipe(z.string().min(1)),
  /** The show logo's URL. The theme supplies it, so a new show logo is a drop-in. */
  logo: nullableText,
  /** "Weekly roundup". Typed by the producer. */
  label: nullableText,
});
export type CornerBugData = z.infer<typeof CornerBugData>;
