import { z } from 'zod';
import { PlayerLook, TeamLook, nullableText, backgroundSport } from '../shared/data.ts';

// Template 11: a quote, a stat or a note, typed by the producer.
//   quote  the words in large type, with who said them below
//   stat   one big number or phrase, with a caption below
//   note   plain text for anything else

export const TEXT_KINDS = ['quote', 'stat', 'note'] as const;

export const FullScreenTextData = z.object({
  /** Which background the stage shows behind this graphic. Optional: none means the flat color. */
  sport: backgroundSport,
  kind: z.enum(TEXT_KINDS).default('quote'),
  text: z
    .string()
    .transform((s) => s.trim())
    .pipe(z.string().min(1)),
  /** Who said it, or the caption under a stat. */
  attribution: nullableText,
  /** A team gives the side bar its color and puts its logo by the attribution. */
  team: TeamLook.nullable().default(null),
  /** A player instead of the logo: their photo fills the side pane, on their team's color. */
  player: PlayerLook.nullable().default(null),
});
export type FullScreenTextData = z.infer<typeof FullScreenTextData>;
