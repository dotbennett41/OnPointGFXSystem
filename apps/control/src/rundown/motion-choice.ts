import type { Graphic, LayerName } from '@extra-point/messaging';
import {
  choicesFor,
  handoff,
  motionFor,
  motionLabel,
  type ResolvedMotion,
} from '@extra-point/stage/src/motion.ts';
import { isBlank, type RundownItem } from './item.ts';
import type { ResolvedItem } from './resolve.ts';

// What the Motion chip shows and changes. An item's motion is either Auto (the theme decides, from
// the template and what comes before it) or a chosen entrance and/or exit. Only a choice is saved:
// Auto leaves nothing on the item, so a theme's rules keep applying and a new rule reaches it.

export type MotionChoice = NonNullable<RundownItem['motion']>;
export { choicesFor };

/** The saved choice with Auto parts left out, or undefined when nothing was chosen. */
export function tidy(choice: MotionChoice): MotionChoice | undefined {
  const next: MotionChoice = {};
  if (choice.enter) next.enter = choice.enter;
  if (choice.exit) next.exit = choice.exit;
  return next.enter || next.exit ? next : undefined;
}

/** What to save after the producer picks one side. An empty value means Auto for that side. */
export function choose(
  item: Pick<RundownItem, 'motion'>,
  side: 'enter' | 'exit',
  value: string,
): { motion: MotionChoice | undefined } {
  return { motion: tidy({ ...item.motion, [side]: value || undefined }) };
}

/** The chip's value: "Auto", or what was chosen. A choice this layer does not have counts as Auto. */
export function chipText(item: Pick<RundownItem, 'motion'>, layer: LayerName = 'full'): string {
  const choices = choicesFor(layer);
  const enter = choices.enter.find((c) => c.id === item.motion?.enter)?.label;
  const exit = choices.exit.find((c) => c.id === item.motion?.exit)?.label;
  if (!enter && !exit) return 'Auto';
  if (enter && exit) return 'Custom';
  return enter ? `In: ${enter}` : `Out: ${exit}`;
}

export interface Neighbor {
  title: string;
  graphic: Graphic;
}

export interface Neighbors {
  before: Neighbor | null;
  after: Neighbor | null;
}

/**
 * The graphics this item meets on its own layer when the rundown is run in order: what is still up
 * when it arrives, and what replaces it. A Blank empties the screen, and a full-screen graphic takes
 * a lower third off, so nothing is met across either. The corner bug has its own key and is skipped,
 * and so is an item that cannot go on air.
 */
export function neighborsOf(
  items: readonly RundownItem[],
  resolved: ReadonlyMap<string, ResolvedItem>,
  id: string,
): Neighbors {
  const at = items.findIndex((item) => item.id === id);
  const own = resolved.get(id)?.layer;
  const look = (step: 1 | -1): Neighbor | null => {
    if (at < 0 || !own) return null;
    for (let i = at + step; i >= 0 && i < items.length; i += step) {
      const item = items[i]!;
      if (isBlank(item)) return null;
      const other = resolved.get(item.id);
      if (!other?.graphic) continue;
      if (other.layer === own) return { title: other.title, graphic: other.graphic };
      if (own === 'lower' && other.layer === 'full') return null;
    }
    return null;
  };
  return { before: look(-1), after: look(1) };
}

export interface AutoText {
  /** What Auto means for each side here, for the first choice in each list. */
  enter: string;
  exit: string;
  /** A sentence for each side where the item next to it changes what plays. */
  notes: string[];
}

/**
 * What Auto does for this item in this place in the rundown. It asks the same functions the stage
 * runs, so it says what will play. Null until the preview has said what the theme's motion is.
 */
export function describeAuto(
  motion: ResolvedMotion | null | undefined,
  layer: LayerName,
  item: Pick<RundownItem, 'template' | 'motion'>,
  { before, after }: Neighbors,
): AutoText | null {
  if (motion === undefined) return null;
  if (motion === null) return { enter: 'Fade', exit: 'Fade', notes: [] };
  const named = (presets: readonly string[]) => motionLabel(presets) ?? 'Fade';
  const auto = { template: item.template };
  const alone = motionFor(motion, layer, auto)!;
  const text: AutoText = { enter: named(alone.enter), exit: named(alone.exit), notes: [] };
  if (before) {
    const how = handoff(motion, layer, before.graphic, { ...item });
    if (how.kind === 'transition') {
      const move = motionLabel(how.name) ?? 'Fade';
      text.enter = move;
      text.notes.push(`Follows ${before.title} with no Blank between: ${move}.`);
    } else {
      const plain = handoff(motion, layer, before.graphic, auto);
      if (plain.kind !== 'transition') text.enter = named(plain.enter);
      text.notes.push(
        `Follows ${before.title} with no Blank between: that leaves first (${named(how.exit)}), then this comes in (${named(how.enter)}).`,
      );
    }
  }
  if (after) {
    const how = handoff(motion, layer, { ...item }, after.graphic);
    if (how.kind === 'transition') {
      const move = motionLabel(how.name) ?? 'Fade';
      text.exit = move;
      text.notes.push(`${after.title} is next with no Blank between: ${move}.`);
    } else {
      const plain = handoff(motion, layer, auto, after.graphic);
      if (plain.kind !== 'transition') text.exit = named(plain.exit);
      text.notes.push(
        `${after.title} is next with no Blank between: this leaves first (${named(how.exit)}), then that comes in (${named(how.enter)}).`,
      );
    }
  }
  return text;
}
