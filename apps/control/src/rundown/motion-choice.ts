import { ENTRANCES, EXITS } from '@extra-point/stage/src/motion.ts';
import type { RundownItem } from './item.ts';

// What the Motion chip shows and changes. An item's motion is either Auto (the theme decides, from
// the template and what comes before it) or a chosen entrance and/or exit. Only a choice is saved:
// Auto leaves nothing on the item, so a theme's rules keep applying and a new rule reaches it.

export type MotionChoice = NonNullable<RundownItem['motion']>;
export { ENTRANCES, EXITS };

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

const labelOf = (list: ReadonlyArray<{ id: string; label: string }>, id: string | undefined) =>
  list.find((entry) => entry.id === id)?.label;

/** The chip's value: "Auto", or what was chosen. */
export function chipText(item: Pick<RundownItem, 'motion'>): string {
  const enter = labelOf(ENTRANCES, item.motion?.enter);
  const exit = labelOf(EXITS, item.motion?.exit);
  if (!enter && !exit) return 'Auto';
  if (enter && exit) return 'Custom';
  return enter ? `In: ${enter}` : `Out: ${exit}`;
}
