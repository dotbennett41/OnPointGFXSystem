import { slotsOf, type SlotDef } from '@extra-point/templates/src/slots.ts';
import type { RundownEnv } from './env.ts';
import type { RundownItem } from './item.ts';
import { playerIdOn, type Side } from './roster.ts';

// The empty shell. An item that cannot be drawn yet (no text, no player, no game) would otherwise
// show a blank checkerboard with its buttons somewhere below the picture. The shell is a drawing of
// where the pieces will go, made of buttons: a first-time producer sees the screen and clicks the
// part they want to fill. It is only ever drawn in the editor, never on air, so nothing here is a
// theme token or a template; it uses the control app's own colors.

export interface ShellPart {
  /** The piece this opens, or null for a part that is only there to show the shape. */
  slot: string | null;
  prompt: string;
  /** Where it goes on the 16:9 picture, as fractions (0 to 1). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Two shades of grey, so neighbouring parts read as two things. */
  tone: 'a' | 'b';
  /** What was already typed or chosen: shown in place of the prompt. */
  filled?: string;
}

type Layout = Omit<ShellPart, 'filled'>[];

const LAYOUTS: Record<string, Layout> = {
  'full-screen-text': [
    { slot: 'team', prompt: 'Pick a team or player', x: 0.06, y: 0.1, w: 0.22, h: 0.8, tone: 'a' },
    { slot: 'text', prompt: 'Click to type the text', x: 0.3, y: 0.1, w: 0.64, h: 0.58, tone: 'b' },
    { slot: 'attribution', prompt: 'Who said it', x: 0.3, y: 0.7, w: 0.64, h: 0.2, tone: 'a' },
  ],
  'head-to-head': [
    {
      slot: 'left-player',
      prompt: 'Choose the left player',
      x: 0.06,
      y: 0.1,
      w: 0.43,
      h: 0.8,
      tone: 'a',
    },
    {
      slot: 'right-player',
      prompt: 'Choose the right player',
      x: 0.51,
      y: 0.1,
      w: 0.43,
      h: 0.8,
      tone: 'b',
    },
  ],
  'player-card': [
    { slot: 'player', prompt: 'Choose a player', x: 0.06, y: 0.1, w: 0.3, h: 0.8, tone: 'a' },
    { slot: null, prompt: 'Their stats show here', x: 0.38, y: 0.1, w: 0.56, h: 0.8, tone: 'b' },
  ],
  'lower-third-name': [
    {
      slot: 'name',
      prompt: 'Click to type the name',
      x: 0.05,
      y: 0.64,
      w: 0.5,
      h: 0.15,
      tone: 'b',
    },
    {
      slot: 'title',
      prompt: 'Click to type the title',
      x: 0.05,
      y: 0.8,
      w: 0.5,
      h: 0.1,
      tone: 'a',
    },
    { slot: 'team', prompt: 'Team', x: 0.57, y: 0.64, w: 0.12, h: 0.26, tone: 'a' },
  ],
  'lower-third-topic': [
    { slot: 'team', prompt: 'Team', x: 0.05, y: 0.72, w: 0.1, h: 0.18, tone: 'a' },
    { slot: 'label', prompt: 'Label (optional)', x: 0.16, y: 0.72, w: 0.4, h: 0.05, tone: 'a' },
    {
      slot: 'topic',
      prompt: 'Click to type the topic',
      x: 0.16,
      y: 0.78,
      w: 0.4,
      h: 0.12,
      tone: 'b',
    },
  ],
  'corner-bug': [
    {
      slot: 'label',
      prompt: 'Click to type the label',
      x: 0.68,
      y: 0.06,
      w: 0.26,
      h: 0.1,
      tone: 'b',
    },
  ],
};

/** For a template with no drawing of its own: its pieces side by side. */
function evenLayout(slots: readonly SlotDef[]): Layout {
  const gap = 0.02;
  const room = 0.88 - gap * (slots.length - 1);
  const w = room / Math.max(1, slots.length);
  return slots.map((s, i) => ({
    slot: s.id,
    prompt: `Choose ${s.label.toLowerCase()}`,
    x: 0.06 + i * (w + gap),
    y: 0.1,
    w,
    h: 0.8,
    tone: i % 2 === 0 ? 'a' : 'b',
  }));
}

/** What a part already holds, in words, when it holds something. */
function filledOf(
  part: Layout[number],
  def: SlotDef | undefined,
  item: RundownItem,
  env: RundownEnv,
): string | undefined {
  if (!def) return undefined;
  if (def.kind === 'text' && def.field) {
    const typed = (item.text[def.field] ?? '').trim();
    return typed || undefined;
  }
  if (def.kind === 'player') {
    const id = playerIdOn(item, (def.side ?? null) as Side, env);
    const name = id ? (env.season.players[id] ?? env.snapshot.guestPlayers[id])?.displayName : null;
    return name ?? undefined;
  }
  void part;
  return undefined;
}

/** The shell for an item that has no picture yet; empty when there is nothing to point at. */
export function shellOf(item: RundownItem, env: RundownEnv): ShellPart[] {
  const known = slotsOf(item.template);
  // The headline is optional and has its own button on the picture, so it is not part of the shell.
  const pickable = known.filter((s) => s.kind !== 'piece' && s.id !== 'headline');
  const layout = LAYOUTS[item.template] ?? evenLayout(pickable);
  return layout.map((part) => {
    const def = part.slot ? known.find((s) => s.id === part.slot) : undefined;
    const filled = filledOf(part, def, item, env);
    return filled ? { ...part, filled } : part;
  });
}

/** Whether the template has a headline the producer can type (the H button on the picture). */
export const hasHeadline = (template: string): boolean =>
  slotsOf(template).some((s) => s.id === 'headline');
