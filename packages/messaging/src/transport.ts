export type TransportStatus = 'connecting' | 'open' | 'closed';

/**
 * A pipe for text. The protocol sits on top, so a transport knows nothing about messages.
 * Two ship here: BroadcastChannel (same browser) and WebSocket (to the bridge).
 */
export interface Transport {
  readonly status: TransportStatus;
  /** Returns false when the message could not be sent, for example while reconnecting. */
  send(text: string): boolean;
  onMessage(handler: (text: string) => void): () => void;
  onStatus(handler: (status: TransportStatus) => void): () => void;
  close(): void;
}

/** Shared listener bookkeeping for transports. */
export class Listeners<T> {
  readonly #handlers = new Set<(value: T) => void>();
  add(handler: (value: T) => void): () => void {
    this.#handlers.add(handler);
    return () => this.#handlers.delete(handler);
  }
  emit(value: T): void {
    for (const handler of [...this.#handlers]) {
      try {
        handler(value);
      } catch {
        // One broken listener must not stop the others or take down the transport.
      }
    }
  }
}
