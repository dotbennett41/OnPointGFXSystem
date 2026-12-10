import { Sport } from '@extra-point/schema';
import { z } from 'zod';

// A rundown item is a template, what it is about, and what the producer typed. It holds choices,
// never drawn data: the data is built from the snapshot each time (resolve.ts), so the same
// rundown re-resolves against next week's snapshot.

/** A game: one picked by id, or one found each week ("WKU's next game"). */
export const GameRef = z.union([
  z.object({ id: z.string().min(1) }),
  z.object({ name: z.literal('lastGame'), team: z.string().min(1), sport: Sport }),
  z.object({ name: z.literal('nextGame'), team: z.string().min(1), sport: Sport }),
]);
export type GameRef = z.infer<typeof GameRef>;

/** A player: one picked by id (any team, or a box-score guest), or a team's top player in a stat. */
export const PlayerRef = z.union([
  z.object({ id: z.string().min(1) }),
  z.object({
    name: z.literal('topPlayer'),
    team: z.string().min(1),
    sport: Sport,
    category: z.string().min(1),
  }),
]);
export type PlayerRef = z.infer<typeof PlayerRef>;

/** Stats for a player card: the season, the latest box score, or a game by id. */
export const StatSource = z.string().min(1).default('season');

export const RundownItem = z.object({
  id: z.string().min(1),
  /** A template id, for example "final-score". */
  template: z.string().min(1),
  /** The sport the item is about, for templates that need one. */
  sport: Sport.nullable(),
  /** Choices that belong to the template: which game, which player, how many rows. */
  params: z.record(z.string(), z.unknown()),
  /** What the producer typed, by field name: name, title, topic, text, attribution, label, headline. */
  text: z.record(z.string(), z.string()),
  /** Optional pieces turned off, by data field (for example "record"). */
  hidden: z.array(z.string()),
  /** A layout variant, when the template has more than one. */
  variant: z.string().nullable(),
  /**
   * How this item comes in and goes out, when the producer chose. Preset names from the stage's
   * motion library. Missing is Auto: the theme decides from the template and what came before.
   */
  motion: z
    .object({ enter: z.string().min(1).optional(), exit: z.string().min(1).optional() })
    .optional(),
});
export type RundownItem = z.infer<typeof RundownItem>;

/**
 * The template id of a Blank item. It draws nothing: taking it clears the full-screen and lower
 * layers (with their exit animations) and leaves the screen transparent. The corner bug stays.
 */
export const BLANK = 'blank';
export const isBlank = (item: Pick<RundownItem, 'template'>): boolean => item.template === BLANK;

export const newBlank = (id: string): RundownItem => newItem(id, BLANK, null);

export function newItem(
  id: string,
  template: string,
  sport: Sport | null,
  params: Record<string, unknown> = {},
  text: Record<string, string> = {},
): RundownItem {
  return { id, template, sport, params, text, hidden: [], variant: null };
}
