import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BroadcastTransport,
  PROTOCOL_VERSION,
  WebSocketTransport,
  applyMessage,
  createControlLink,
  createMemoryHub,
  createOutputLink,
  decode,
  emptyState,
  encode,
  randomId,
  type Envelope,
  Graphic,
  type LayerName,
  type Message,
  type OutputHandlers,
} from './index.ts';

const graphic = (id: string, data: Graphic['data'] = { n: 1 }): Graphic => ({
  id,
  template: 'final-score',
  data,
});
const flush = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('protocol', () => {
  const envelope = (msg: Message): Envelope => ({
    v: PROTOCOL_VERSION,
    id: 'abc',
    role: 'control',
    sentAt: 1,
    msg,
  });

  it('round-trips every kind of message', () => {
    const messages: Message[] = [
      { type: 'take', layer: 'full', graphic: graphic('g'), seq: 5, at: null },
      { type: 'update', layer: 'full', id: 'g', data: { a: [1, 2] }, seq: 6, at: 100 },
      { type: 'clear', layer: 'lower', seq: 7, at: null },
      { type: 'panic', seq: 8 },
      { type: 'state-request' },
      {
        type: 'state-reply',
        seq: 9,
        layers: { bug: null, lower: null, full: graphic('g') },
      },
      { type: 'log', level: 'warn', message: 'x' },
    ];
    for (const msg of messages) expect(decode(encode(envelope(msg)))?.msg).toEqual(msg);
  });

  it('rejects text that is not a valid envelope', () => {
    expect(decode('not json')).toBeNull();
    expect(decode('{}')).toBeNull();
    expect(decode(encode({ ...envelope({ type: 'panic', seq: 1 }), v: 2 as 1 }))).toBeNull();
    expect(
      decode(JSON.stringify({ ...envelope({ type: 'panic', seq: 1 }), msg: { type: 'nope' } })),
    ).toBeNull();
    // A layer that does not exist.
    expect(
      decode(
        JSON.stringify(envelope({ type: 'clear', layer: 'side' as LayerName, seq: 1, at: null })),
      ),
    ).toBeNull();
    // Data that cannot be JSON, such as undefined, is not accepted in a graphic.
    expect(
      decode(
        JSON.stringify(
          envelope({
            type: 'take',
            layer: 'full',
            graphic: { id: 'g', template: 't' } as Graphic,
            seq: 1,
            at: null,
          }),
        ),
      ),
    ).toBeNull();
  });

  it('makes distinct hex ids without randomUUID', () => {
    const ids = new Set(Array.from({ length: 200 }, randomId));
    expect(ids.size).toBe(200);
    expect([...ids][0]).toMatch(/^[0-9a-f]{24}$/);
  });
});

describe('program state', () => {
  const take = (layer: LayerName, id: string, seq: number): Message => ({
    type: 'take',
    layer,
    graphic: graphic(id),
    seq,
    at: null,
  });

  it('follows the layer rules of the plan', () => {
    let s = emptyState();
    s = applyMessage(s, take('lower', 'name', 1));
    s = applyMessage(s, take('bug', 'bug', 2));
    expect(s.layers.lower?.id).toBe('name');
    s = applyMessage(s, take('full', 'final', 3));
    expect(s.layers.lower).toBeNull(); // a full-screen take clears the lower layer
    expect(s.layers.bug?.id).toBe('bug');
    s = applyMessage(s, take('lower', 'name2', 4));
    expect(s.layers.full?.id).toBe('final'); // a lower take leaves the full layer up
    expect(s.seq).toBe(4);
  });

  it('updates only what is on air, and clears and panics', () => {
    let s = applyMessage(emptyState(), take('full', 'final', 1));
    const same = applyMessage(s, {
      type: 'update',
      layer: 'full',
      id: 'other',
      data: 1,
      seq: 2,
      at: null,
    });
    expect(same).toBe(s);
    s = applyMessage(s, {
      type: 'update',
      layer: 'full',
      id: 'final',
      data: { n: 2 },
      seq: 3,
      at: null,
    });
    expect(s.layers.full?.data).toEqual({ n: 2 });
    s = applyMessage(s, { type: 'clear', layer: 'full', seq: 4, at: null });
    expect(s.layers.full).toBeNull();
    s = applyMessage(applyMessage(s, take('bug', 'b', 5)), { type: 'panic', seq: 6 });
    expect(s.layers).toEqual(emptyState().layers);
    expect(s.seq).toBe(6);
  });

  it('adopts a state reply only if it is not older', () => {
    const current = applyMessage(emptyState(), take('full', 'new', 10));
    const older: Message = {
      type: 'state-reply',
      seq: 5,
      layers: { bug: null, lower: null, full: graphic('old') },
    };
    expect(applyMessage(current, older)).toBe(current);
    const newer: Message = { ...older, seq: 11 };
    expect(applyMessage(current, newer).layers.full?.id).toBe('old');
  });

  it('ignores messages that are not state changes', () => {
    const s = emptyState();
    expect(applyMessage(s, { type: 'state-request' })).toBe(s);
    expect(applyMessage(s, { type: 'log', level: 'info', message: 'x' })).toBe(s);
  });
});

// A recorder standing in for the stage.
function recorder() {
  const calls: string[] = [];
  const handlers: OutputHandlers = {
    take: (layer, g, o) => calls.push(`take ${layer} ${g.id} ${o.animate ? 'anim' : 'static'}`),
    update: (layer, id) => calls.push(`update ${layer} ${id}`),
    clear: (layer) => calls.push(`clear ${layer}`),
    panic: () => calls.push('panic'),
  };
  return { calls, handlers };
}

describe('control and output', () => {
  it('plays take, update, clear and panic on the output', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    rec.calls.length = 0;

    control.take('full', graphic('final'));
    control.update('full', 'final', { n: 2 });
    control.clear('full');
    control.take('bug', graphic('bug'));
    control.panic();
    await flush();
    expect(rec.calls).toEqual([
      'take full final anim',
      'update full final',
      'clear full',
      'take bug bug anim',
      'panic',
    ]);
    expect(control.state().layers).toEqual(emptyState().layers);
  });

  it('starts a scheduled change after the delay, whatever the two clocks say', async () => {
    const hub = createMemoryHub();
    // The control PC's clock is a day ahead of the output PC's.
    const control = createControlLink({
      transport: hub.connect(),
      now: () => Date.now() + 86_400_000,
    });
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    rec.calls.length = 0;

    control.take('full', graphic('final'), { delayMs: 500 });
    await vi.advanceTimersByTimeAsync(499);
    expect(rec.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(2);
    expect(rec.calls).toEqual(['take full final anim']);
  });

  it('keeps a layer in order when a late change arrives after a newer one', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    rec.calls.length = 0;

    control.take('full', graphic('slow'), { delayMs: 500 });
    control.take('full', graphic('fast'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(rec.calls).toEqual(['take full fast anim']); // the older take is dropped, not replayed over it
  });

  it('a panic beats a change that was scheduled before it', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    rec.calls.length = 0;
    control.take('full', graphic('late'), { delayMs: 500 });
    control.panic();
    await vi.advanceTimersByTimeAsync(1000);
    expect(rec.calls).toEqual(['panic']);
  });

  it('reports the connection as it is now, for a page that renders after it opened', () => {
    const hub = createMemoryHub();
    expect(createControlLink({ transport: hub.connect() }).status).toBe('open');
  });

  it('lets the output page report its own problems to the control app', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const logs: string[] = [];
    control.onLog((level, message) => logs.push(`${level}: ${message}`));
    const output = createOutputLink({ transport: hub.connect(), handlers: recorder().handlers });
    await flush();
    output.log('warn', 'Logo for Liberty did not load');
    await flush();
    expect(logs).toEqual(['warn: Logo for Liberty did not load']);
  });

  it('reports a failing handler to the control app and keeps going', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const logs: string[] = [];
    control.onLog((level, message) => logs.push(`${level}: ${message}`));
    const rec = recorder();
    createOutputLink({
      transport: hub.connect(),
      handlers: {
        ...rec.handlers,
        take: (layer) => {
          if (layer === 'full') throw new Error('template exploded');
          rec.calls.push(`take ${layer}`);
        },
      },
    });
    await flush();
    control.take('full', graphic('bad'));
    control.take('bug', graphic('ok'));
    await flush();
    expect(logs).toEqual(['error: take full failed: template exploded']);
    expect(rec.calls).toContain('take bug');
  });

  it('ignores a message that arrives twice', async () => {
    const hub = createMemoryHub();
    const sender = hub.connect();
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    rec.calls.length = 0;
    const text = encode({
      v: PROTOCOL_VERSION,
      id: 'same',
      role: 'control',
      sentAt: 1,
      msg: { type: 'take', layer: 'bug', graphic: graphic('b'), seq: 50, at: null },
    });
    sender.send(text);
    sender.send(text);
    await flush();
    expect(rec.calls).toEqual(['take bug b anim']);
  });
});

describe('recovery', () => {
  it('redraws the program, with no animation, when an output loads after takes', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    control.take('bug', graphic('bug'));
    control.take('full', graphic('final'));
    control.take('lower', graphic('name'));

    const rec = recorder();
    const output = createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    expect(output.synced).toBe(true);
    expect(rec.calls).toEqual([
      'take full final static',
      'take lower name static',
      'take bug bug static',
    ]);
  });

  it('draws nothing for an empty program, and does not redraw what is already up', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const rec = recorder();
    const transport = hub.connect();
    createOutputLink({ transport, handlers: rec.handlers });
    await flush();
    expect(rec.calls).toEqual([]);

    control.take('full', graphic('final'));
    await flush();
    rec.calls.length = 0;
    transport.setStatus('open'); // a reconnect asks again
    await flush();
    expect(rec.calls).toEqual([]);
  });

  it('after a reconnect, removes a graphic that was cleared while it was away', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const rec = recorder();
    const transport = hub.connect();
    createOutputLink({ transport, handlers: rec.handlers });
    control.take('bug', graphic('bug'));
    await flush();
    transport.setStatus('closed');
    control.clear('bug'); // the output misses this
    transport.setStatus('open');
    await flush();
    expect(rec.calls.at(-1)).toBe('clear bug');
  });

  it('does not let a late, older state reply undo a newer take', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const stale = hub.connect();
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers });
    await flush();
    control.take('full', graphic('new'));
    await flush();
    rec.calls.length = 0;
    stale.send(
      encode({
        v: PROTOCOL_VERSION,
        id: 'late',
        role: 'bridge',
        sentAt: 1,
        msg: {
          type: 'state-reply',
          seq: 1,
          layers: { bug: null, lower: null, full: graphic('old') },
        },
      }),
    );
    await flush();
    expect(rec.calls).toEqual([]);
  });

  it('keeps asking until someone answers', async () => {
    const hub = createMemoryHub();
    const listener = hub.connect();
    let requests = 0;
    listener.onMessage((text) => {
      if (decode(text)?.msg.type === 'state-request') requests++;
    });
    const rec = recorder();
    createOutputLink({ transport: hub.connect(), handlers: rec.handlers, retryMs: 1000 });
    await vi.advanceTimersByTimeAsync(3500);
    expect(requests).toBe(4); // at load, then every second
    createControlLink({ transport: hub.connect() });
    await vi.advanceTimersByTimeAsync(1100);
    const after = requests;
    await vi.advanceTimersByTimeAsync(5000);
    expect(requests).toBe(after); // answered, so it stops
  });

  it('a reloaded control app learns the program from the bridge and counts on from it', async () => {
    const hub = createMemoryHub();
    const bridge = hub.connect();
    const program = {
      seq: 5_000_000_000_000,
      layers: { bug: null, lower: null, full: graphic('on-air') },
    };
    bridge.onMessage((text) => {
      if (decode(text)?.msg.type !== 'state-request') return;
      bridge.send(
        encode({
          v: PROTOCOL_VERSION,
          id: randomId(),
          role: 'bridge',
          sentAt: 1,
          msg: { type: 'state-reply', ...program },
        }),
      );
    });
    const control = createControlLink({ transport: hub.connect() });
    await flush();
    expect(control.state().layers.full?.id).toBe('on-air');

    const seen: number[] = [];
    bridge.onMessage((text) => {
      const msg = decode(text)?.msg;
      if (msg?.type === 'take') seen.push(msg.seq);
    });
    control.take('bug', graphic('bug'));
    await flush();
    expect(seen[0]).toBeGreaterThan(program.seq);
  });

  it('a second output joining gets the program without disturbing the first', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const first = recorder();
    createOutputLink({ transport: hub.connect(), handlers: first.handlers });
    await flush();
    control.take('full', graphic('final'));
    await flush();
    first.calls.length = 0;
    const second = recorder();
    createOutputLink({ transport: hub.connect(), handlers: second.handlers });
    await flush();
    expect(second.calls).toEqual(['take full final static']);
    expect(first.calls).toEqual([]);
  });

  it('tells the control app when an output connects', async () => {
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    const seen = vi.fn();
    control.onOutputConnected(seen);
    createOutputLink({ transport: hub.connect(), handlers: recorder().handlers });
    await flush();
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('BroadcastTransport', () => {
  it('delivers to other pages with the same name, and not to the sender', async () => {
    const a = new BroadcastTransport('xp-test');
    const b = new BroadcastTransport('xp-test');
    const other = new BroadcastTransport('xp-other');
    const got: string[] = [];
    const own: string[] = [];
    const elsewhere: string[] = [];
    b.onMessage((t) => got.push(t));
    a.onMessage((t) => own.push(t));
    other.onMessage((t) => elsewhere.push(t));
    vi.useRealTimers();
    expect(a.send('hello')).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(got).toEqual(['hello']);
    expect(own).toEqual([]);
    expect(elsewhere).toEqual([]);
    a.close();
    expect(a.send('x')).toBe(false);
    expect(a.status).toBe('closed');
    b.close();
    other.close();
  });

  it('runs the whole protocol between a control app and an output', async () => {
    vi.useRealTimers();
    const control = createControlLink({ transport: new BroadcastTransport('xp-e2e') });
    control.take('full', graphic('final'));
    const rec = recorder();
    const out = createOutputLink({
      transport: new BroadcastTransport('xp-e2e'),
      handlers: rec.handlers,
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(rec.calls).toEqual(['take full final static']);
    out.dispose();
    control.dispose();
  });
});

// A WebSocket stand-in that the test drives by hand.
class FakeSocket {
  static instances: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  sent: string[] = [];
  closed = false;
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.instances.push(this);
  }
  send(text: string) {
    this.sent.push(text);
  }
  close() {
    this.closed = true;
  }
}

describe('WebSocketTransport', () => {
  beforeEach(() => {
    FakeSocket.instances = [];
  });
  const make = () =>
    new WebSocketTransport('ws://bridge/bridge', {
      WebSocketImpl: FakeSocket as unknown as typeof WebSocket,
      minBackoffMs: 100,
      maxBackoffMs: 400,
    });

  it('connects, sends, receives, and drops sends while it is not open', () => {
    const t = make();
    const socket = FakeSocket.instances[0] as FakeSocket;
    expect(t.status).toBe('connecting');
    expect(t.send('early')).toBe(false);
    socket.onopen?.();
    expect(t.status).toBe('open');
    expect(t.send('hi')).toBe(true);
    expect(socket.sent).toEqual(['hi']);
    const got: string[] = [];
    t.onMessage((m) => got.push(m));
    socket.onmessage?.({ data: 'from bridge' });
    socket.onmessage?.({ data: new ArrayBuffer(2) }); // binary is ignored
    expect(got).toEqual(['from bridge']);
  });

  it('reconnects with a growing wait, and resets the wait after a good connection', async () => {
    const t = make();
    const statuses: string[] = [];
    t.onStatus((s) => statuses.push(s));
    (FakeSocket.instances[0] as FakeSocket).onclose?.();
    expect(FakeSocket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeSocket.instances).toHaveLength(2);
    (FakeSocket.instances[1] as FakeSocket).onclose?.(); // second failure waits 200
    await vi.advanceTimersByTimeAsync(199);
    expect(FakeSocket.instances).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(2);
    expect(FakeSocket.instances).toHaveLength(3);
    (FakeSocket.instances[2] as FakeSocket).onopen?.();
    expect(t.status).toBe('open');
    (FakeSocket.instances[2] as FakeSocket).onclose?.();
    await vi.advanceTimersByTimeAsync(100); // back to the first wait
    expect(FakeSocket.instances).toHaveLength(4);
    expect(statuses).toContain('open');
  });

  it('never waits longer than the maximum', async () => {
    make();
    for (let i = 0; i < 6; i++) {
      (FakeSocket.instances.at(-1) as FakeSocket).onclose?.();
      await vi.advanceTimersByTimeAsync(400);
    }
    expect(FakeSocket.instances.length).toBeGreaterThanOrEqual(7);
  });

  it('stops for good when closed', async () => {
    const t = make();
    t.close();
    (FakeSocket.instances[0] as FakeSocket).onclose?.();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(t.status).toBe('closed');
    expect((FakeSocket.instances[0] as FakeSocket).closed).toBe(true);
  });
});

describe('a motion choice on a graphic', () => {
  it('is optional, so a graphic without one is still valid', () => {
    expect(Graphic.safeParse({ id: 'a', template: 't', data: {} }).success).toBe(true);
    expect(
      Graphic.safeParse({ id: 'a', template: 't', data: {}, motion: { enter: 'in-fade' } }).success,
    ).toBe(true);
    expect(
      Graphic.safeParse({ id: 'a', template: 't', data: {}, motion: { enter: '' } }).success,
    ).toBe(false);
  });
});
