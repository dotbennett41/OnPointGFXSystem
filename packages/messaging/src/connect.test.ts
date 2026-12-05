import { describe, expect, it } from 'vitest';
import { bridgeUrl, connectFromParams } from './connect.ts';

const http = { protocol: 'http:', host: '192.168.1.20:8787' };
const q = (s: string) => new URLSearchParams(s);

describe('bridgeUrl', () => {
  it('uses BroadcastChannel when there is no bridge parameter', () => {
    expect(bridgeUrl(q(''), 'output', http)).toBeNull();
    expect(bridgeUrl(q('mode=green'), 'control', http)).toBeNull();
  });
  it('auto means the host that served the page, with the matching scheme', () => {
    expect(bridgeUrl(q('bridge=auto'), 'output', http)).toBe(
      'ws://192.168.1.20:8787/bridge?role=output',
    );
    expect(
      bridgeUrl(q('bridge=auto'), 'control', { protocol: 'https:', host: 'pc.local:8787' }),
    ).toBe('wss://pc.local:8787/bridge?role=control');
  });
  it('takes an explicit address, with or without /bridge, and adds the token', () => {
    expect(bridgeUrl(q('bridge=ws://gfx:8787&token=s3'), 'control', http)).toBe(
      'ws://gfx:8787/bridge?role=control&token=s3',
    );
    expect(bridgeUrl(q('bridge=ws://gfx:8787/bridge/'), 'output', http)).toBe(
      'ws://gfx:8787/bridge?role=output',
    );
  });
  it('encodes a token that needs it', () => {
    expect(bridgeUrl(q('bridge=auto&token=a%26b%3Dc'), 'output', http)).toContain(
      'token=a%26b%3Dc',
    );
  });
  it('rejects anything that is not a websocket address', () => {
    expect(() => bridgeUrl(q('bridge=http://x'), 'output', http)).toThrow(/bridge must be/);
    expect(() => bridgeUrl(q('bridge=javascript:1'), 'output', http)).toThrow(/bridge must be/);
  });
});

describe('connectFromParams', () => {
  it('builds a websocket transport for a bridge and a channel otherwise', () => {
    const sockets: string[] = [];
    class FakeSocket {
      constructor(url: string) {
        sockets.push(url);
      }
      close() {}
      send() {}
    }
    const ws = connectFromParams(q('bridge=auto'), 'output', http, {
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
    });
    expect(ws.kind).toBe('bridge');
    expect(sockets).toEqual(['ws://192.168.1.20:8787/bridge?role=output']);
    ws.transport.close();

    const names: string[] = [];
    class FakeChannel {
      constructor(name: string) {
        names.push(name);
      }
      close() {}
      postMessage() {}
    }
    const bc = connectFromParams(q('channel=room2'), 'control', http, {
      BroadcastImpl: FakeChannel as unknown as typeof BroadcastChannel,
    });
    expect(bc.kind).toBe('broadcast');
    expect(names).toEqual(['room2']);
  });
});
