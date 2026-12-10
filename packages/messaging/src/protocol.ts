import { z } from 'zod';

// The one protocol between the control app and the output page. It is the same over
// BroadcastChannel and over a WebSocket to the bridge. Everything is plain JSON.

export const PROTOCOL_VERSION = 1;

export const LAYERS = ['bug', 'lower', 'full'] as const;
export const LayerName = z.enum(LAYERS);
export type LayerName = z.infer<typeof LayerName>;

/** What is on a layer: which graphic, which template draws it, and the data it was bound with. */
/**
 * What the operator chose for one item, as preset names from the stage's motion library. Missing
 * means Auto: the theme decides. It rides with the graphic so an output that reloads gets it back.
 */
export const ItemMotion = z.object({
  enter: z.string().min(1).optional(),
  exit: z.string().min(1).optional(),
});
export type ItemMotion = z.infer<typeof ItemMotion>;

export const Graphic = z.object({
  id: z.string().min(1),
  template: z.string().min(1),
  data: z.json(),
  motion: ItemMotion.optional(),
});
export type Graphic = z.infer<typeof Graphic>;

// `seq` orders changes: it only goes up, even across control-app reloads (see control.ts).
// `at` is when the change should start, on the control app's clock. Receivers never compare it
// with their own clock. They wait (at - sentAt), so two PCs with different clocks still agree.
const timing = { seq: z.number().int().nonnegative(), at: z.number().nullable() };

export const Take = z.object({
  type: z.literal('take'),
  layer: LayerName,
  graphic: Graphic,
  ...timing,
});
export const Update = z.object({
  type: z.literal('update'),
  layer: LayerName,
  id: z.string().min(1),
  data: z.json(),
  ...timing,
});
export const Clear = z.object({ type: z.literal('clear'), layer: LayerName, ...timing });
/** Cut every layer off at once, no transition. */
export const Panic = z.object({ type: z.literal('panic'), seq: timing.seq });
/** Sent by an output when it loads or reconnects, and by the control app when it loads. */
export const StateRequest = z.object({ type: z.literal('state-request') });
export const StateReply = z.object({
  type: z.literal('state-reply'),
  seq: timing.seq,
  layers: z.object({
    bug: Graphic.nullable(),
    lower: Graphic.nullable(),
    full: Graphic.nullable(),
  }),
});
/** Output to control: problems are logged here, never drawn on screen. */
export const Log = z.object({
  type: z.literal('log'),
  level: z.enum(['info', 'warn', 'error']),
  message: z.string(),
});

export const Message = z.discriminatedUnion('type', [
  Take,
  Update,
  Clear,
  Panic,
  StateRequest,
  StateReply,
  Log,
]);
export type Message = z.infer<typeof Message>;

export const Role = z.enum(['control', 'output', 'bridge']);
export type Role = z.infer<typeof Role>;

export const Envelope = z.object({
  v: z.literal(PROTOCOL_VERSION),
  /** Unique per message, so a message that arrives by two routes is acted on once. */
  id: z.string().min(1),
  role: Role,
  /** The sender's clock, in milliseconds. Only used to turn `at` into a delay. */
  sentAt: z.number(),
  msg: Message,
});
export type Envelope = z.infer<typeof Envelope>;

export type StateChange = Extract<Message, { type: 'take' | 'update' | 'clear' | 'panic' }>;

export const isStateChange = (msg: Message): msg is StateChange =>
  msg.type === 'take' || msg.type === 'update' || msg.type === 'clear' || msg.type === 'panic';

/** Reads one message from text. Returns null for anything that is not a valid envelope. */
export function decode(text: string): Envelope | null {
  try {
    const parsed = Envelope.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export const encode = (envelope: Envelope): string => JSON.stringify(envelope);

/**
 * A random id. Uses getRandomValues, not randomUUID, because randomUUID is missing on pages
 * served over plain http from another PC, which is how the control app may be opened.
 */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
