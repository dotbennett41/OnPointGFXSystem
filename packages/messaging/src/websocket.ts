import { Listeners, type Transport, type TransportStatus } from './transport.ts';

export interface WebSocketTransportOptions {
  /** For tests. Defaults to the browser or Node WebSocket. */
  WebSocketImpl?: typeof WebSocket;
  /** First wait before reconnecting. Doubles up to maxBackoffMs. */
  minBackoffMs?: number;
  maxBackoffMs?: number;
}

/**
 * WebSocket transport to the bridge. Reconnects forever with backoff until closed, because the
 * bridge restarting or the room network blinking must never need a page reload on air.
 * Messages sent while disconnected are dropped, not queued: the output asks for the current state
 * when it reconnects, so a stale queue would only replay old takes.
 */
export class WebSocketTransport implements Transport {
  status: TransportStatus = 'connecting';
  readonly #url: string;
  readonly #Impl: typeof WebSocket;
  readonly #minBackoff: number;
  readonly #maxBackoff: number;
  readonly #messages = new Listeners<string>();
  readonly #statuses = new Listeners<TransportStatus>();
  #socket: WebSocket | null = null;
  #timer: ReturnType<typeof setTimeout> | null = null;
  #backoff: number;
  #closed = false;

  constructor(url: string, options: WebSocketTransportOptions = {}) {
    this.#url = url;
    this.#Impl = options.WebSocketImpl ?? WebSocket;
    this.#minBackoff = options.minBackoffMs ?? 500;
    this.#maxBackoff = options.maxBackoffMs ?? 5000;
    this.#backoff = this.#minBackoff;
    this.#connect();
  }

  #setStatus(status: TransportStatus): void {
    if (this.status === status) return;
    this.status = status;
    this.#statuses.emit(status);
  }

  #connect(): void {
    if (this.#closed) return;
    this.#setStatus('connecting');
    let socket: WebSocket;
    try {
      socket = new this.#Impl(this.#url);
    } catch {
      this.#retry();
      return;
    }
    this.#socket = socket;
    socket.onopen = () => {
      this.#backoff = this.#minBackoff;
      this.#setStatus('open');
    };
    socket.onmessage = (event: MessageEvent) => {
      if (typeof event.data === 'string') this.#messages.emit(event.data);
    };
    // onerror is always followed by onclose, so the retry lives in one place.
    socket.onclose = () => {
      if (this.#socket === socket) this.#socket = null;
      this.#retry();
    };
  }

  #retry(): void {
    if (this.#closed) return;
    this.#setStatus('connecting');
    this.#timer = setTimeout(() => this.#connect(), this.#backoff);
    this.#backoff = Math.min(this.#backoff * 2, this.#maxBackoff);
  }

  send(text: string): boolean {
    if (this.status !== 'open' || !this.#socket) return false;
    try {
      this.#socket.send(text);
      return true;
    } catch {
      return false;
    }
  }
  onMessage(handler: (text: string) => void) {
    return this.#messages.add(handler);
  }
  onStatus(handler: (status: TransportStatus) => void) {
    return this.#statuses.add(handler);
  }
  close(): void {
    this.#closed = true;
    if (this.#timer) clearTimeout(this.#timer);
    this.#socket?.close();
    this.#setStatus('closed');
  }
}
