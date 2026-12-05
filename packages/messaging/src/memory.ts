import { Listeners, type Transport, type TransportStatus } from './transport.ts';

/**
 * An in-memory relay for tests and demos: every message sent by one connection reaches all the
 * others, like the bridge does, and never the sender. Delivery is on a microtask, like a real pipe.
 */
export function createMemoryHub() {
  const connections = new Set<MemoryTransport>();
  class MemoryTransport implements Transport {
    status: TransportStatus = 'open';
    readonly messages = new Listeners<string>();
    readonly statuses = new Listeners<TransportStatus>();
    send(text: string): boolean {
      if (this.status !== 'open') return false;
      for (const other of connections) {
        if (other !== this && other.status === 'open') {
          queueMicrotask(() => other.messages.emit(text));
        }
      }
      return true;
    }
    onMessage(handler: (text: string) => void) {
      return this.messages.add(handler);
    }
    onStatus(handler: (status: TransportStatus) => void) {
      return this.statuses.add(handler);
    }
    setStatus(status: TransportStatus) {
      this.status = status;
      this.statuses.emit(status);
    }
    close() {
      connections.delete(this);
      this.setStatus('closed');
    }
  }
  return {
    connect(): Transport & { setStatus(status: TransportStatus): void } {
      const transport = new MemoryTransport();
      connections.add(transport);
      return transport;
    },
  };
}
