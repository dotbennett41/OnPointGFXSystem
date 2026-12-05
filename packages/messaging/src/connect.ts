import { BroadcastTransport } from './broadcast.ts';
import type { Transport } from './transport.ts';
import { WebSocketTransport } from './websocket.ts';

// Both pages pick their transport from the page's own URL, so an OBS browser source, a bookmark
// and a preview frame all use the same few parameters:
//
//   ?bridge=auto           the bridge that served this page (ws:// or wss:// to the same host)
//   ?bridge=ws://host:8787 a bridge somewhere else
//   ?token=SECRET          the bridge token, if it has one
//   ?channel=name          the BroadcastChannel name when there is no bridge (default extra-point)
//
// With no bridge parameter the two pages talk over BroadcastChannel, which only works between
// pages of the same browser.

export interface PageLocation {
  protocol: string;
  host: string;
}

export interface ConnectOptions {
  /** For tests. */
  WebSocketImpl?: typeof WebSocket;
  BroadcastImpl?: typeof BroadcastChannel;
}

export type TransportKind = 'bridge' | 'broadcast';

/** The bridge address for these parameters, or null for BroadcastChannel. */
export function bridgeUrl(
  params: URLSearchParams,
  role: 'control' | 'output',
  page: PageLocation,
): string | null {
  const wanted = params.get('bridge');
  if (!wanted) return null;
  let base: string;
  if (wanted === 'auto') {
    base = `${page.protocol === 'https:' ? 'wss' : 'ws'}://${page.host}/bridge`;
  } else if (/^wss?:\/\//.test(wanted)) {
    base = wanted.replace(/\/+$/, '');
    // Accept either the host or the full /bridge address.
    if (!/\/bridge$/.test(base)) base += '/bridge';
  } else {
    throw new Error(`bridge must be "auto" or a ws:// or wss:// address, not "${wanted}"`);
  }
  const url = new URL(base);
  url.searchParams.set('role', role);
  const token = params.get('token');
  if (token) url.searchParams.set('token', token);
  return url.toString();
}

export function connectFromParams(
  params: URLSearchParams,
  role: 'control' | 'output',
  page: PageLocation,
  options: ConnectOptions = {},
): { transport: Transport; kind: TransportKind } {
  const url = bridgeUrl(params, role, page);
  if (url) {
    const transport = new WebSocketTransport(url, { WebSocketImpl: options.WebSocketImpl });
    return { transport, kind: 'bridge' };
  }
  const transport = new BroadcastTransport(
    params.get('channel') ?? 'extra-point',
    options.BroadcastImpl,
  );
  return { transport, kind: 'broadcast' };
}
