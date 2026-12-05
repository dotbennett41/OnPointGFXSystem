import {
  decode,
  encode,
  randomId,
  PROTOCOL_VERSION,
  type Envelope,
  type Message,
  type Role,
} from './protocol.ts';
import type { Transport } from './transport.ts';

export interface Endpoint {
  /** Wraps the message in an envelope and sends it. Returns false if the transport could not. */
  send(msg: Message): boolean;
  /** Called for every valid envelope from someone else, once per message id. */
  onEnvelope(handler: (envelope: Envelope) => void): () => void;
  /** Called with text that was not a valid envelope. Never shown on screen. */
  onInvalid(handler: (text: string) => void): () => void;
}

/**
 * Turns a text transport into typed messages. Drops invalid text and repeats of a message id,
 * which can happen if a message reaches a page by two routes.
 */
export function createEndpoint(
  transport: Transport,
  role: Role,
  now: () => number = Date.now,
): Endpoint {
  const handlers = new Set<(e: Envelope) => void>();
  const invalid = new Set<(text: string) => void>();
  const seen = new Set<string>();

  transport.onMessage((text) => {
    const envelope = decode(text);
    if (!envelope) {
      for (const h of [...invalid]) h(text);
      return;
    }
    if (seen.has(envelope.id)) return;
    seen.add(envelope.id);
    // Remember only the recent ids. Old ones can never arrive again.
    if (seen.size > 500) seen.delete(seen.values().next().value as string);
    for (const h of [...handlers]) h(envelope);
  });

  return {
    send(msg) {
      return transport.send(
        encode({ v: PROTOCOL_VERSION, id: randomId(), role, sentAt: now(), msg }),
      );
    },
    onEnvelope(handler) {
      handlers.add(handler);
      return () => handlers.delete(handler);
    },
    onInvalid(handler) {
      invalid.add(handler);
      return () => invalid.delete(handler);
    },
  };
}
