import { z } from 'zod';
import { TeamLook } from '../shared/data.ts';

// Template 2: a name and an optional title or role, typed by the producer, on a team's color
// when a team is picked and on a neutral panel when not.
const text = z.string().transform((s) => s.trim());
export const LowerThirdNameData = z.object({
  name: text.pipe(z.string().min(1)),
  title: text
    .nullable()
    .default(null)
    .transform((s) => (s ? s : null)),
  /** The team whose color and logo go behind the name. Null for a neutral panel. */
  team: TeamLook.nullable().default(null),
});
export type LowerThirdNameData = z.infer<typeof LowerThirdNameData>;
