import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startBridge, type Bridge } from '../../../bridge/src/server.ts';
import {
  bridgeHttpBase,
  bridgeTransport,
  chooseTransport,
  EpisodeError,
  EpisodeExists,
  fallbackTransport,
  memoryTransport,
  publishEpisode,
  type EpisodeTransport,
} from '../publish/index.ts';
import { createEditor } from '../rundown/editor.ts';
import { newItem } from '../rundown/item.ts';
import { memoryBackend, openStore, parseState, type Store } from '../state/index.ts';
import { liveSource, loadEpisode, newerVersion, stampMismatch, unload } from './load.ts';

const stamp = { week: '2026-W49', seasonDataVersion: 'v3' };
const at = new Date('2026-12-07T15:00:00Z');

async function room(name: string, text = 'Sam') {
  const store = await openStore({
    backend: memoryBackend(),
    machine: { id: name, name },
    now: () => at,
  });
  const editor = createEditor(store, { newId: () => 'x', now: () => at });
  editor.create('Week 49', [newItem('a', 'lower-third-name', null, {}, { name: text })]);
  return { store, editor };
}
async function controlRoom(): Promise<Store> {
  return openStore({
    backend: memoryBackend(),
    machine: { id: 'control', name: 'Control room' },
    now: () => at,
  });
}

describe('stampMismatch', () => {
  it('is quiet when the week and the season data match', () => {
    expect(stampMismatch(stamp, stamp)).toEqual([]);
  });
  it('names each difference in plain words', () => {
    const found = stampMismatch(stamp, { week: '2026-W50', seasonDataVersion: 'v4' });
    expect(found).toHaveLength(2);
    expect(found[0]?.text).toContain('built for week 2026-W49, and this PC has week 2026-W50');
    expect(found[1]?.text).toContain('season data v3, and this PC has v4');
  });
});

describe('loading a version', () => {
  it('copies the whole episode into this PC and drops local quick fixes', async () => {
    const transport = memoryTransport();
    await publishEpisode({ store: (await room('Build room')).store, transport, stamp });
    const store = await controlRoom();
    store.update((d) => {
      d.quickFixes.push({ id: 'q', itemId: 'a', field: 'text.name', value: 'Local', at: '' });
    });
    const result = await loadEpisode({ store, transport, number: 1, here: stamp, now: () => at });
    expect(result).toEqual({ status: 'loaded', number: 1, droppedFixes: 1 });
    const loaded = store.get().loaded!;
    expect(loaded).toMatchObject({
      number: 1,
      name: 'Week 49',
      publishedBy: 'Build room',
      loadedAt: at.toISOString(),
      stamp,
    });
    expect(store.get().quickFixes).toEqual([]);
    expect(liveSource(store.get()).items.map((i) => i.text['name'])).toEqual(['Sam']);
  });

  it('warns and stops on a stamp mismatch, changing nothing, until it is confirmed', async () => {
    const transport = memoryTransport();
    await publishEpisode({ store: (await room('Build room')).store, transport, stamp });
    const store = await controlRoom();
    store.update((d) => {
      d.quickFixes.push({ id: 'q', itemId: 'a', field: 'text.name', value: 'Local', at: '' });
    });
    const here = { week: '2026-W50', seasonDataVersion: 'v3' };
    const stopped = await loadEpisode({ store, transport, number: 1, here });
    expect(stopped.status).toBe('mismatch');
    expect(store.get().loaded).toBeNull();
    expect(store.get().quickFixes).toHaveLength(1);
    const confirmed = await loadEpisode({ store, transport, number: 1, here, confirmed: true });
    expect(confirmed.status).toBe('loaded');
    expect(store.get().loaded?.number).toBe(1);
  });

  it('keeps what is loaded when a later load fails', async () => {
    const transport = memoryTransport();
    await publishEpisode({ store: (await room('Build room')).store, transport, stamp });
    const store = await controlRoom();
    await loadEpisode({ store, transport, number: 1, here: stamp });
    await expect(loadEpisode({ store, transport, number: 9, here: stamp })).rejects.toThrow(
      'Version 9 is not there.',
    );
    expect(store.get().loaded?.number).toBe(1);
  });

  it('runs on after the transport is gone, and after a restart', async () => {
    const transport = memoryTransport();
    await publishEpisode({ store: (await room('Build room')).store, transport, stamp });
    const backend = memoryBackend();
    const store = await openStore({ backend, machine: { id: 'control', name: 'C' } });
    await loadEpisode({ store, transport, number: 1, here: stamp });
    await store.settled();
    transport.files.clear();
    const reopened = parseState(backend.text!);
    expect(reopened.loaded?.number).toBe(1);
    expect(liveSource(reopened).items).toHaveLength(1);
  });

  it('applies the episode overrides it carries', async () => {
    const { store: build } = await room('Build room');
    build.update((d) => {
      d.overrides.push({
        path: 'players.p1.displayName',
        value: 'A',
        scope: 'permanent',
        week: null,
      });
    });
    const transport = memoryTransport();
    await publishEpisode({ store: build, transport, stamp });
    const store = await controlRoom();
    await loadEpisode({ store, transport, number: 1, here: stamp });
    expect(store.get().loaded?.overrides.map((o) => o.path)).toEqual(['players.p1.displayName']);
  });

  it("unload goes back to this PC's own rundown", async () => {
    const transport = memoryTransport();
    await publishEpisode({ store: (await room('Build room', 'Remote')).store, transport, stamp });
    const { store } = await room('Control room', 'Own');
    await loadEpisode({ store, transport, number: 1, here: stamp });
    expect(liveSource(store.get()).items[0]?.text['name']).toBe('Remote');
    unload(store);
    expect(liveSource(store.get()).items[0]?.text['name']).toBe('Own');
  });

  it('liveSource skips what it cannot read, and counts it', async () => {
    const { store } = await room('Control room');
    store.update((d) => {
      d.rundowns[0]!.items.push({ broken: true });
    });
    expect(liveSource(store.get())).toMatchObject({ unreadable: 1 });
    expect(liveSource(store.get()).items).toHaveLength(1);
  });
});

describe('a new version while running', () => {
  it('is noticed only when it is newer than the one loaded', async () => {
    const transport = memoryTransport();
    const { store: build } = await room('Build room');
    await publishEpisode({ store: build, transport, stamp });
    const listing = async () => (await transport.list()).episodes;
    expect(newerVersion(null, await listing())?.number).toBe(1);
    expect(newerVersion({ number: 1 }, await listing())).toBeNull();
    await publishEpisode({ store: build, transport, stamp });
    expect(newerVersion({ number: 1 }, await listing())?.number).toBe(2);
    expect(newerVersion({ number: 2 }, await listing())).toBeNull();
    expect(newerVersion(null, [])).toBeNull();
  });

  it('changes nothing here until accepted: loading it is a separate step', async () => {
    const transport = memoryTransport();
    const build = await room('Build room');
    await publishEpisode({ store: build.store, transport, stamp });
    const store = await controlRoom();
    await loadEpisode({ store, transport, number: 1, here: stamp });
    build.editor.update('a', { text: { name: 'Samuel' } });
    await publishEpisode({ store: build.store, transport, stamp });
    expect(liveSource(store.get()).items[0]?.text['name']).toBe('Sam');
    await loadEpisode({ store, transport, number: 2, here: stamp });
    expect(liveSource(store.get()).items[0]?.text['name']).toBe('Samuel');
  });
});

describe('fallbackTransport', () => {
  const failing = (label: string): EpisodeTransport => ({
    kind: 'folder',
    label,
    async list() {
      throw new EpisodeError('gone');
    },
    async read() {
      throw new EpisodeError('gone');
    },
    async write() {
      throw new EpisodeError('gone');
    },
  });

  it('writes to the next one when the first fails, and says where', async () => {
    const second = memoryTransport('Second');
    const both = fallbackTransport([failing('First'), second]);
    const { store } = await room('Build room');
    const done = await publishEpisode({ store, transport: both, stamp });
    expect(done.label).toBe('Second');
    expect(second.files.size).toBe(1);
  });

  it('writes to the first when it works', async () => {
    const first = memoryTransport('First');
    const second = memoryTransport('Second');
    const { store } = await room('Build room');
    await publishEpisode({ store, transport: fallbackTransport([first, second]), stamp });
    expect([first.files.size, second.files.size]).toEqual([1, 0]);
  });

  it('does not fall back from a number that is already taken', async () => {
    const first = memoryTransport('First');
    const second = memoryTransport('Second');
    const { store } = await room('Build room');
    const done = await publishEpisode({ store, transport: first, stamp });
    await expect(fallbackTransport([first, second]).write(done.episode)).rejects.toBeInstanceOf(
      EpisodeExists,
    );
    expect(second.files.size).toBe(0);
  });

  it('lists from every transport, merged, and says what it could not reach', async () => {
    const first = memoryTransport('First');
    const second = memoryTransport('Second');
    const { store } = await room('Build room');
    await publishEpisode({ store, transport: first, stamp });
    await publishEpisode({ store, transport: second, stamp }); // this PC's next number: 2
    const listing = await fallbackTransport([first, second, failing('Third')]).list();
    expect(listing.episodes.map((e) => e.number)).toEqual([2, 1]);
    expect(listing.problems).toEqual(['Third: gone']);
  });

  it('refuses when nothing can be reached, and reads from whichever has the version', async () => {
    await expect(fallbackTransport([failing('A'), failing('B')]).list()).rejects.toThrow(
      'A: gone B: gone',
    );
    const second = memoryTransport('Second');
    const { store } = await room('Build room');
    await publishEpisode({ store, transport: second, stamp });
    const episode = await fallbackTransport([failing('A'), second]).read(1);
    expect(episode.number).toBe(1);
  });
});

describe('choosing transports', () => {
  const page = { origin: 'http://pc.local:8787' };
  it('works out the bridge address from the page parameters', () => {
    expect(bridgeHttpBase(new URLSearchParams('bridge=auto'), page)).toBe('http://pc.local:8787');
    expect(bridgeHttpBase(new URLSearchParams('bridge=ws://10.0.0.5:8787'), page)).toBe(
      'http://10.0.0.5:8787',
    );
    expect(bridgeHttpBase(new URLSearchParams('bridge=wss://host/bridge'), page)).toBe(
      'https://host',
    );
    expect(bridgeHttpBase(new URLSearchParams(''), page)).toBeNull();
  });
  it('offers none, one, or both in order', () => {
    expect(chooseTransport({ dir: null, params: new URLSearchParams(''), page })).toBeNull();
    expect(
      chooseTransport({ dir: null, params: new URLSearchParams('bridge=auto'), page })?.kind,
    ).toBe('bridge');
    const dir = { name: 'P' } as never;
    expect(chooseTransport({ dir, params: new URLSearchParams(''), page })?.kind).toBe('folder');
    const both = chooseTransport({ dir, params: new URLSearchParams('bridge=auto'), page });
    expect(both?.kind).toBe('combined');
    expect(both?.label).toBe('Shared folder P, then Bridge pc.local:8787');
  });
});

describe('the bridge transport, against a real bridge', () => {
  let dir: string;
  const bridges: Bridge[] = [];
  afterEach(async () => {
    for (const b of bridges.splice(0)) await b.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  });
  async function start(token: string | null = null) {
    dir = await mkdtemp(path.join(tmpdir(), 'bridge-transport-'));
    const bridge = await startBridge({
      port: 0,
      host: '127.0.0.1',
      root: null,
      stateDir: dir,
      token,
    });
    bridges.push(bridge);
    return `http://127.0.0.1:${bridge.port}`;
  }

  it('publishes from one room and loads in another, over HTTP', async () => {
    const base = await start();
    const build = bridgeTransport({ base });
    const control = bridgeTransport({ base });
    const { store: buildStore } = await room('Build room');
    const done = await publishEpisode({ store: buildStore, transport: build, stamp });
    expect(done.label).toBe(`Bridge 127.0.0.1:${new URL(base).port}`);
    const listing = await control.list();
    expect(listing.episodes.map((e) => e.number)).toEqual([1]);
    expect(listing.episodes[0]).toMatchObject({
      name: 'Week 49',
      machineName: 'Build room',
      items: 1,
    });
    const store = await controlRoom();
    const loaded = await loadEpisode({ store, transport: control, number: 1, here: stamp });
    expect(loaded.status).toBe('loaded');
    expect(liveSource(store.get()).items[0]?.text['name']).toBe('Sam');
  });

  it('refuses to replace a version, and numbers the next one above', async () => {
    const base = await start();
    const transport = bridgeTransport({ base });
    const { store } = await room('Build room');
    const first = await publishEpisode({ store, transport, stamp });
    await expect(transport.write(first.episode)).rejects.toBeInstanceOf(EpisodeExists);
    const second = await publishEpisode({ store, transport, stamp });
    expect(second.episode.number).toBe(2);
  });

  it('says plainly when the token is wrong and when the bridge is not there', async () => {
    const base = await start('s3cret');
    await expect(bridgeTransport({ base, token: 'nope' }).list()).rejects.toThrow(
      'The bridge refused the token.',
    );
    expect((await bridgeTransport({ base, token: 's3cret' }).list()).episodes).toEqual([]);
    const gone = base.replace(/:\d+$/, ':1');
    await expect(bridgeTransport({ base: gone }).list()).rejects.toThrow(
      /Cannot reach the bridge at 127.0.0.1:1/,
    );
    await expect(bridgeTransport({ base, token: 's3cret' }).read(5)).rejects.toThrow(
      'Version 5 is not on the bridge.',
    );
  });
});
