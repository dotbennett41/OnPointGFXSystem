import type { ControlLink, Graphic, LayerName } from '@extra-point/messaging';
import { finiteAnimations } from '@extra-point/stage/src/motion.ts';

// Plays one graphic's way in and way out in a preview frame: the graphic before it (if there is
// one) is already up, this one arrives, holds, and then leaves or gives way to the next. It drives
// the real output, so what plays here is what plays on air.

export interface PlayRequest {
  layer: LayerName;
  graphic: Graphic;
  /** What is on screen on this layer when it arrives. Null for an empty screen. */
  before: Graphic | null;
  /** What replaces it. Null when it simply leaves. */
  after: Graphic | null;
}

/** How long the first graphic, and then this one, stay up once everything has stopped moving. */
export const HOLD_MS = 900;
const STEP_MS = 60;
/** Longer than any exit followed by an entrance. A stuck animation cannot hold the preview. */
const CAP_MS = 9000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Resolves once nothing has moved for a few steps in a row (an exit hands over to an entrance). */
async function still(host: HTMLElement, stopped: () => boolean): Promise<void> {
  let quiet = 0;
  for (let ms = 0; ms < CAP_MS && quiet < 4 && !stopped(); ms += STEP_MS) {
    await wait(STEP_MS);
    quiet = finiteAnimations(host).some((a) => a.playState === 'running') ? 0 : quiet + 1;
  }
}

/** Runs the sequence. `stopped` is asked between steps, so a newer request ends it at once. */
export async function playMotion(
  control: Pick<ControlLink, 'take' | 'clear'>,
  host: HTMLElement,
  request: PlayRequest,
  stopped: () => boolean,
): Promise<void> {
  if (request.before) await wait(HOLD_MS);
  if (stopped()) return;
  control.take(request.layer, request.graphic);
  await still(host, stopped);
  await wait(HOLD_MS);
  if (stopped()) return;
  if (request.after) control.take(request.layer, request.after);
  else control.clear(request.layer);
  await still(host, stopped);
  if (!stopped()) await wait(HOLD_MS / 2);
}
