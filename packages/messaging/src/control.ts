import { createEndpoint } from './endpoint.ts';
import type { Graphic, LayerName, Message } from './protocol.ts';
import { applyMessage, emptyState, type ProgramState } from './state.ts';
import type { Transport, TransportStatus } from './transport.ts';

export interface ControlLinkOptions {
  transport: Transport;
  now?: () => number;
}

export interface Timing {
  /** Start the change this many milliseconds from now, for example to sync two outputs. */
  delayMs?: number;
}

export interface ControlLink {
  take(layer: LayerName, graphic: Graphic, timing?: Timing): boolean;
  update(layer: LayerName, id: string, data: Graphic['data'], timing?: Timing): boolean;
  clear(layer: LayerName, timing?: Timing): boolean;
  panic(): boolean;
  /** What the control app believes is on air. */
  state(): ProgramState;
  onState(handler: (state: ProgramState) => void): () => void;
  /** Problems the output logged. The control app shows these, never the screen. */
  onLog(handler: (level: 'info' | 'warn' | 'error', message: string) => void): () => void;
  /** An output loaded or reconnected and asked for the state. */
  onOutputConnected(handler: () => void): () => void;
  onStatus(handler: (status: TransportStatus) => void): () => void;
  /** The connection now. A page that renders late reads this, because it missed the event. */
  readonly status: TransportStatus;
  dispose(): void;
}

/**
 * The control app's side. It holds program state, assigns sequence numbers, and answers every
 * output that asks what is on air, so an output that reloads redraws without animating.
 *
 * Sequence numbers start from the clock, so a control app that reloads continues above anything
 * the output or the bridge has already seen, with no stored counter.
 */
export function createControlLink(options: ControlLinkOptions): ControlLink {
  const now = options.now ?? Date.now;
  const endpoint = createEndpoint(options.transport, 'control', now);
  let state = emptyState();
  let lastSeq = 0;
  const stateHandlers = new Set<(s: ProgramState) => void>();
  const logHandlers = new Set<(level: 'info' | 'warn' | 'error', message: string) => void>();
  const connectedHandlers = new Set<() => void>();

  const nextSeq = () => (lastSeq = Math.max(lastSeq + 1, now()));
  const setState = (next: ProgramState) => {
    if (next === state) return;
    state = next;
    for (const h of [...stateHandlers]) h(state);
  };
  const at = (timing?: Timing) => (timing?.delayMs ? now() + timing.delayMs : null);
  const send = (msg: Message) => {
    // Our own state changes first, so the screen of the control app never lags the output.
    setState(applyMessage(state, msg));
    return endpoint.send(msg);
  };
  const requestState = () => endpoint.send({ type: 'state-request' });

  endpoint.onEnvelope((envelope) => {
    const { msg } = envelope;
    if (msg.type === 'state-request' && envelope.role === 'output') {
      endpoint.send({ type: 'state-reply', seq: state.seq, layers: state.layers });
      for (const h of [...connectedHandlers]) h();
    } else if (msg.type === 'state-reply' && envelope.role === 'bridge') {
      // After a reload the bridge remembers what was on air. Adopt it, and keep counting above it.
      lastSeq = Math.max(lastSeq, msg.seq);
      setState(applyMessage(state, msg));
    } else if (msg.type === 'log' && envelope.role === 'output') {
      for (const h of [...logHandlers]) h(msg.level, msg.message);
    }
  });

  // Ask what is on air, now and whenever the connection comes back.
  const offStatus = options.transport.onStatus((status) => {
    if (status === 'open') requestState();
  });
  if (options.transport.status === 'open') requestState();

  return {
    take: (layer, graphic, timing) =>
      send({ type: 'take', layer, graphic, seq: nextSeq(), at: at(timing) }),
    update: (layer, id, data, timing) =>
      send({ type: 'update', layer, id, data, seq: nextSeq(), at: at(timing) }),
    clear: (layer, timing) => send({ type: 'clear', layer, seq: nextSeq(), at: at(timing) }),
    panic: () => send({ type: 'panic', seq: nextSeq() }),
    state: () => state,
    onState(handler) {
      stateHandlers.add(handler);
      return () => stateHandlers.delete(handler);
    },
    onLog(handler) {
      logHandlers.add(handler);
      return () => logHandlers.delete(handler);
    },
    onOutputConnected(handler) {
      connectedHandlers.add(handler);
      return () => connectedHandlers.delete(handler);
    },
    onStatus: (handler) => options.transport.onStatus(handler),
    get status() {
      return options.transport.status;
    },
    dispose() {
      offStatus();
      options.transport.close();
    },
  };
}
