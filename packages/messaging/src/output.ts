import { createEndpoint } from './endpoint.ts';
import { LAYERS, type Envelope, type Graphic, type LayerName } from './protocol.ts';
import { applyMessage, emptyState, sameGraphic, type ProgramState } from './state.ts';
import type { Transport } from './transport.ts';

/** What the output page does for each message. The page wires these to the stage. */
export interface OutputHandlers {
  take(layer: LayerName, graphic: Graphic, options: { animate: boolean }): void;
  update(layer: LayerName, id: string, data: Graphic['data']): void;
  clear(layer: LayerName): void;
  panic(): void;
}

export interface OutputLinkOptions {
  transport: Transport;
  handlers: OutputHandlers;
  now?: () => number;
  /** How often to ask again for the state until someone answers. Default 2000. */
  retryMs?: number;
}

export interface OutputLink {
  /** What this output is showing, by its own bookkeeping. */
  state(): ProgramState;
  /** True once a state reply has arrived since the last connect. */
  readonly synced: boolean;
  /** Tell the control app about a problem. It shows in its log panel and never on screen. */
  log(level: 'info' | 'warn' | 'error', message: string): void;
  dispose(): void;
}

/**
 * The output page's side. On load, and on every reconnect, it asks for the current state and
 * redraws it with no animation. After that it plays each take, update and clear when its start
 * time arrives. An old message never overwrites a newer one on the same layer. A handler that
 * throws is reported to the control app and never reaches the screen.
 */
export function createOutputLink(options: OutputLinkOptions): OutputLink {
  const { transport, handlers } = options;
  const now = options.now ?? Date.now;
  const endpoint = createEndpoint(transport, 'output', now);
  let shown: ProgramState = emptyState();
  const lastSeq: Record<LayerName, number> = { bug: 0, lower: 0, full: 0 };
  let synced = false;
  let retry: ReturnType<typeof setInterval> | null = null;
  let disposed = false;

  const log = (level: 'info' | 'warn' | 'error', message: string) =>
    endpoint.send({ type: 'log', level, message });
  const guard = (what: string, run: () => void) => {
    try {
      run();
    } catch (error) {
      log('error', `${what} failed: ${(error as Error).message}`);
    }
  };

  function stopRetry(): void {
    if (retry) clearInterval(retry);
    retry = null;
  }
  function requestState(): void {
    synced = false;
    endpoint.send({ type: 'state-request' });
    stopRetry();
    retry = setInterval(() => endpoint.send({ type: 'state-request' }), options.retryMs ?? 2000);
  }

  // Redraw what the reply says is on air, with no animation, touching only what differs.
  function restore(target: ProgramState): void {
    let fullChanged = false;
    for (const layer of ['full', 'lower', 'bug'] as const) {
      // A reply older than a change this output already played must not undo it.
      if (target.seq < lastSeq[layer]) continue;
      const want = target.layers[layer];
      // A new full-screen graphic clears the lower layer on the stage, so lower is redrawn.
      const differs =
        !sameGraphic(shown.layers[layer], want) ||
        (layer === 'lower' && fullChanged && want !== null);
      if (!differs) continue;
      if (layer === 'full') fullChanged = true;
      guard(`Restore ${layer}`, () => {
        if (want) handlers.take(layer, want, { animate: false });
        else handlers.clear(layer);
      });
    }
    const layers = { ...shown.layers };
    for (const layer of LAYERS) {
      if (target.seq < lastSeq[layer]) continue;
      layers[layer] = target.layers[layer];
      lastSeq[layer] = target.seq;
    }
    shown = { seq: Math.max(shown.seq, target.seq), layers };
  }

  function run(envelope: Envelope): void {
    const { msg } = envelope;
    if (msg.type === 'take' || msg.type === 'update' || msg.type === 'clear') {
      if (msg.seq <= lastSeq[msg.layer]) return; // a newer change already reached this layer
      lastSeq[msg.layer] = msg.seq;
      guard(`${msg.type} ${msg.layer}`, () => {
        if (msg.type === 'take') {
          handlers.take(msg.layer, msg.graphic, { animate: true });
          // The stage clears the lower layer for a full-screen take, so ordering must follow suit.
          if (msg.layer === 'full') lastSeq.lower = Math.max(lastSeq.lower, msg.seq);
        } else if (msg.type === 'update') handlers.update(msg.layer, msg.id, msg.data);
        else handlers.clear(msg.layer);
      });
      shown = applyMessage(shown, msg);
    } else if (msg.type === 'panic') {
      for (const layer of LAYERS) lastSeq[layer] = Math.max(lastSeq[layer], msg.seq);
      guard('panic', () => handlers.panic());
      shown = applyMessage(shown, msg);
    }
  }

  endpoint.onEnvelope((envelope) => {
    if (disposed || envelope.role === 'output') return;
    const { msg } = envelope;
    if (msg.type === 'state-reply') {
      stopRetry();
      synced = true;
      restore(applyMessage(emptyState(), msg));
    } else if (msg.type === 'take' || msg.type === 'update' || msg.type === 'clear') {
      // Wait out the start time. The delay is measured on the sender's clock alone.
      const delay = msg.at === null ? 0 : Math.max(0, msg.at - envelope.sentAt);
      if (delay === 0) run(envelope);
      else setTimeout(() => !disposed && run(envelope), delay);
    } else if (msg.type === 'panic') {
      run(envelope);
    }
  });

  const offStatus = transport.onStatus((status) => {
    if (status === 'open') requestState();
  });
  if (transport.status === 'open') requestState();

  return {
    state: () => shown,
    get synced() {
      return synced;
    },
    log,
    dispose() {
      disposed = true;
      stopRetry();
      offStatus();
      transport.close();
    },
  };
}
