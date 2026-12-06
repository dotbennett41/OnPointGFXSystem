import { z } from 'zod';
import { TeamLook } from '../shared/data.ts';

// Template 3: a topic line typed by the producer, with a team's logo and color if one is picked.

export const LowerThirdTopicData = z.object({
  topic: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1)),
  /** The team whose logo and color go with the topic. Null for a neutral bar. */
  team: TeamLook.nullable().default(null),
});
export type LowerThirdTopicData = z.infer<typeof LowerThirdTopicData>;
