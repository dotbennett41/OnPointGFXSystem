import { Listeners, type Transport, type TransportStatus } from './transport.ts';

/**
 * BroadcastChannel transport: control and output are pages of the same site in the same browser.
 * Used for the fallback setup and for development. No server.
 */
export class BroadcastTransport implements Transport {
  status: TransportStatus = 'open';
  readonly #channel: BroadcastChannel;
  readonly #messages = new Listeners<string>();
  readonly #statuses = new Listeners<TransportStatus>();

  constructor(name = 'extra-point', Impl: typeof BroadcastChannel = BroadcastChannel) {
    this.#channel = new Impl(name);
    this.#channel.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') this.#messages.emit(event.data);
    };
  }

  send(text: string): boolean {
    if (this.status !== 'open') return false;
    this.#channel.postMessage(text);
    return true;
  }
  onMessage(handler: (text: string) => void) {
    return this.#messages.add(handler);
  }
  onStatus(handler: (status: TransportStatus) => void) {
    return this.#statuses.add(handler);
  }
  close(): void {
    this.status = 'closed';
    this.#channel.close();
    this.#statuses.emit('closed');
  }
}
