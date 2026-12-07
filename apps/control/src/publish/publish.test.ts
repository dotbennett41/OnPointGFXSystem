import { describe, expect, it } from 'vitest';
import { newItem, type RundownItem } from '../rundown/item.ts';
import { createEditor } from '../rundown/editor.ts';
import { memoryBackend, openStore, parseState } from '../state/index.ts';
import {
  currentContent,
  episodeFileName,
  episodeNumberOf,
  EpisodeError,
  fingerprint,
  parseEpisode,
  publishEpisode,
  publishStatus,
  serializeEpisode,
  EpisodeExists,
  folderTransport,
  memoryTransport,
  type EpisodeDir,
} from './index.ts';

const stamp = { week: '2026-W49', seasonDataVersion: '2026-27@3' };
const at = new Date('2026-12-07T15:00:00Z');

async function setup(
  items: RundownItem[] = [newItem('a', 'lower-third-name', null, {}, { name: 'Sam' })],
) {
  const store = await openStore({
    backend: memoryBackend(),
    machine: { id: 'build', name: 'Build room' },
    now: () => at,
  });
  let n = 0;
  const editor = createEditor(store, { newId: () => `id${++n}`, now: () => at });
  editor.create('Week 49', items);
  return { store, editor };
}

/** A folder tree in memory with the parts of the File System Access API the transport uses. */
function fakeTree(name = 'Program'): EpisodeDir & { tree: Map<string, Map<string, string>> } {
  const tree = new Map<string, Map<string, string>>();
  const dirOf = (folder: string): EpisodeDir => ({
    name: folder,
    async getFileHandle(file, options) {
      const files = tree.get(folder)!;
      if (!files.has(file)) {
        if (!options?.create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
        files.set(file, '');
      }
      return {
        async getFile() {
          return { text: async () => files.get(file)! };
        },
        async createWritable() {
          let buffer = '';
          return {
            async write(data: string) {
              buffer = data;
            },
            async close() {
              files.set(file, buffer);
            },
          };
        },
      };
    },
    async getDirectoryHandle() {
      throw new Error('not used');
    },
    async *values() {
      for (const file of tree.get(folder)!.keys()) yield { kind: 'file', name: file };
    },
  });
  const root: EpisodeDir & { tree: typeof tree } = {
    tree,
    name,
    async getFileHandle() {
      throw new Error('not used');
    },
    async getDirectoryHandle(sub, options) {
      if (!tree.has(sub)) {
        if (!options?.create) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
        tree.set(sub, new Map());
      }
      return dirOf(sub);
    },
    async *values() {},
  };
  return root;
}

describe('episode files', () => {
  it('names files by number and ignores anything else in the folder', () => {
    expect(episodeFileName(7)).toBe('episode-007.json');
    expect(episodeFileName(1234)).toBe('episode-1234.json');
    expect(episodeNumberOf('episode-007.json')).toBe(7);
    expect(episodeNumberOf('episode-007-DESKTOP-conflict.json')).toBeNull();
    expect(episodeNumberOf('state-abc.json')).toBeNull();
  });

  it('parses back what was written, and refuses a newer format or damage plainly', async () => {
    const { store } = await setup();
    const published = await publishEpisode({
      store,
      transport: memoryTransport(),
      stamp,
      now: () => at,
    });
    const text = serializeEpisode(published.episode);
    expect(parseEpisode(text)).toEqual(published.episode);
    expect(() => parseEpisode('{')).toThrow('not valid JSON');
    expect(() => parseEpisode(JSON.stringify({ ...published.episode, format: 9 }))).toThrow(
      'newer than this app understands',
    );
    expect(() => parseEpisode(JSON.stringify({ ...published.episode, rundown: {} }))).toThrow(
      EpisodeError,
    );
  });
});

describe('what is published', () => {
  it('holds the rundown, its typed text, this week and permanent overrides, and the stamp', async () => {
    const { store } = await setup();
    store.update((d) => {
      d.overrides.push(
        { path: 'players.p1.displayName', value: 'A', scope: 'permanent', week: null },
        { path: 'players.p2.displayName', value: 'B', scope: 'week', week: '2026-W49' },
        { path: 'players.p3.displayName', value: 'C', scope: 'week', week: '2026-W48' },
      );
      d.quickFixes.push({ id: 'q', itemId: 'a', field: 'text.name', value: 'Local', at: '' });
    });
    const transport = memoryTransport();
    const { episode } = await publishEpisode({ store, transport, stamp, now: () => at });
    expect(episode.number).toBe(1);
    expect(episode.stamp).toEqual(stamp);
    expect(episode.rundown.items[0]?.text['name']).toBe('Sam');
    expect(episode.overrides.map((o) => o.path)).toEqual([
      'players.p1.displayName',
      'players.p2.displayName',
    ]);
    // A quick fix is local to its PC and never travels.
    expect(serializeEpisode(episode)).not.toContain('Local');
    expect(episode.publishedBy).toEqual({ id: 'build', name: 'Build room' });
  });

  it('leaves out items it cannot read, and says how many', async () => {
    const { store } = await setup();
    store.update((d) => {
      d.rundowns[0]!.items.push({ nonsense: true });
    });
    const { unreadable, episode } = await publishEpisode({
      store,
      transport: memoryTransport(),
      stamp,
    });
    expect(unreadable).toBe(1);
    expect(episode.rundown.items).toHaveLength(1);
  });
});

describe('publishing', () => {
  it('numbers versions one after another and never replaces one', async () => {
    const { store } = await setup();
    const transport = memoryTransport();
    const first = await publishEpisode({ store, transport, stamp });
    const second = await publishEpisode({ store, transport, stamp });
    expect([first.episode.number, second.episode.number]).toEqual([1, 2]);
    expect([...transport.files.keys()]).toEqual([1, 2]);
    await expect(transport.write(first.episode)).rejects.toBeInstanceOf(EpisodeExists);
    expect(transport.files.get(1)).toBe(serializeEpisode(first.episode));
  });

  it('numbers above what the folder already holds, even from another PC', async () => {
    const { store } = await setup();
    const transport = memoryTransport();
    const other = await setup();
    await publishEpisode({ store: other.store, transport, stamp });
    await publishEpisode({ store: other.store, transport, stamp });
    const mine = await publishEpisode({ store, transport, stamp });
    expect(mine.episode.number).toBe(3);
  });

  it('never reuses a number this PC published, even if the folder lost the file', async () => {
    const { store } = await setup();
    await publishEpisode({ store, transport: memoryTransport(), stamp });
    await publishEpisode({ store, transport: memoryTransport(), stamp });
    const fresh = await publishEpisode({ store, transport: memoryTransport(), stamp });
    expect(fresh.episode.number).toBe(3);
  });

  it('moves to the next number when another PC takes it between listing and writing', async () => {
    const { store } = await setup();
    const transport = memoryTransport();
    const other = memoryTransport();
    await publishEpisode({ store: (await setup()).store, transport: other, stamp });
    const realList = transport.list.bind(transport);
    transport.list = async () => {
      const listing = await realList();
      // Another PC publishes version 1 right after we looked.
      transport.files.set(1, other.files.get(1)!);
      return listing;
    };
    const { episode } = await publishEpisode({ store, transport, stamp });
    expect(episode.number).toBe(2);
  });

  it('refuses with nothing to publish, and says so', async () => {
    const empty = await openStore({ backend: memoryBackend(), machine: { id: 'x', name: 'X' } });
    await expect(
      publishEpisode({ store: empty, transport: memoryTransport(), stamp }),
    ).rejects.toThrow('no rundown to publish');
    const blank = await setup([]);
    await expect(
      publishEpisode({ store: blank.store, transport: memoryTransport(), stamp }),
    ).rejects.toThrow('rundown is empty');
  });

  it('writes nothing and records nothing when the transport fails', async () => {
    const { store } = await setup();
    const transport = memoryTransport();
    transport.write = async () => {
      throw new Error('disk is full');
    };
    await expect(publishEpisode({ store, transport, stamp })).rejects.toThrow('disk is full');
    expect(store.get().published).toEqual([]);
  });

  it('remembers what was published in the state file', async () => {
    const backend = memoryBackend();
    const store = await openStore({ backend, machine: { id: 'b', name: 'B' }, now: () => at });
    createEditor(store, { newId: () => 'x', now: () => at }).create('Show', [
      newItem('a', 'lower-third-name', null, {}, { name: 'Sam' }),
    ]);
    await publishEpisode({ store, transport: memoryTransport(), stamp, now: () => at });
    await store.settled();
    const reread = parseState(backend.text!);
    expect(reread.published).toHaveLength(1);
    expect(reread.published[0]).toMatchObject({ number: 1, publishedAt: at.toISOString() });
  });
});

describe('the Publish button state', () => {
  it('says never, then current, then changed after an edit, then current after publishing again', async () => {
    const { store, editor } = await setup();
    const content = () => currentContent(store.get(), stamp)!.content;
    expect(publishStatus(store.get(), content())).toEqual({ kind: 'never' });
    const transport = memoryTransport();
    await publishEpisode({ store, transport, stamp, now: () => at });
    expect(publishStatus(store.get(), content())).toMatchObject({ kind: 'current', number: 1 });
    editor.update('a', { text: { name: 'Samuel' } });
    expect(publishStatus(store.get(), content())).toMatchObject({ kind: 'changed', number: 1 });
    await publishEpisode({ store, transport, stamp, now: () => at });
    expect(publishStatus(store.get(), content())).toMatchObject({ kind: 'current', number: 2 });
  });

  it('counts a new override and a new week as changes, and ignores a quick fix', async () => {
    const { store } = await setup();
    await publishEpisode({ store, transport: memoryTransport(), stamp });
    const status = (s = stamp) =>
      publishStatus(store.get(), currentContent(store.get(), s)!.content);
    store.update((d) => {
      d.quickFixes.push({ id: 'q', itemId: 'a', field: 'text.name', value: 'x', at: '' });
    });
    expect(status().kind).toBe('current');
    store.update((d) => {
      d.overrides.push({
        path: 'players.p1.displayName',
        value: 'A',
        scope: 'permanent',
        week: null,
      });
    });
    expect(status().kind).toBe('changed');
    expect(status({ ...stamp, week: '2026-W50' }).kind).toBe('changed');
  });

  it('says so when the last version was another rundown', async () => {
    const { store, editor } = await setup();
    await publishEpisode({ store, transport: memoryTransport(), stamp });
    editor.create('Another', [newItem('z', 'lower-third-name', null, {}, { name: 'Z' })]);
    expect(publishStatus(store.get(), currentContent(store.get(), stamp)!.content).kind).toBe(
      'other',
    );
  });

  it('a fingerprint ignores key order', () => {
    const a = currentContent(parseState(JSON.stringify(emptyDoc())), stamp);
    expect(a).toBeNull();
    const content = {
      rundown: { id: 'r', name: 'n', items: [] },
      overrides: [],
      stamp,
    };
    expect(fingerprint(content)).toBe(
      fingerprint({ stamp, overrides: [], rundown: { items: [], name: 'n', id: 'r' } }),
    );
    expect(fingerprint(content)).not.toBe(
      fingerprint({ ...content, stamp: { ...stamp, week: 'x' } }),
    );
  });
});

function emptyDoc() {
  return {
    version: 1,
    machine: { id: 'm', name: 'M' },
    savedAt: at.toISOString(),
    snapshot: null,
    overrides: [],
    rundowns: [],
    activeRundownId: null,
    quickFixes: [],
    history: [],
  };
}

describe('the shared folder transport', () => {
  it('writes into an episodes folder, lists newest first, and reads a version back', async () => {
    const root = fakeTree();
    const transport = folderTransport(root);
    expect((await transport.list()).episodes).toEqual([]);
    const { store } = await setup();
    await publishEpisode({ store, transport, stamp, now: () => at });
    await publishEpisode({ store, transport, stamp, now: () => at });
    expect([...root.tree.get('episodes')!.keys()]).toEqual([
      'episode-001.json',
      'episode-002.json',
    ]);
    const listing = await transport.list();
    expect(listing.episodes.map((e) => e.number)).toEqual([2, 1]);
    expect(listing.episodes[0]).toMatchObject({
      name: 'Week 49',
      machineName: 'Build room',
      items: 1,
    });
    expect((await transport.read(1)).number).toBe(1);
    expect(transport.label).toBe('Shared folder Program');
  });

  it('never overwrites a version that is already there', async () => {
    const root = fakeTree();
    const transport = folderTransport(root);
    const { store } = await setup();
    const { episode } = await publishEpisode({ store, transport, stamp, now: () => at });
    const before = root.tree.get('episodes')!.get('episode-001.json');
    await expect(
      transport.write({ ...episode, rundown: { ...episode.rundown, name: 'Other' } }),
    ).rejects.toBeInstanceOf(EpisodeExists);
    expect(root.tree.get('episodes')!.get('episode-001.json')).toBe(before);
  });

  it('lists a damaged file as a problem and keeps the rest, ignoring files that are not episodes', async () => {
    const root = fakeTree();
    const transport = folderTransport(root);
    const { store } = await setup();
    await publishEpisode({ store, transport, stamp });
    const files = root.tree.get('episodes')!;
    files.set('episode-002.json', '{ broken');
    files.set('notes.txt', 'hello');
    files.set('episode-001-DESKTOP-conflict.json', '{}');
    const listing = await transport.list();
    expect(listing.episodes.map((e) => e.number)).toEqual([1]);
    expect(listing.problems).toEqual([expect.stringContaining('episode-002.json')]);
  });

  it('says plainly when a version is not there', async () => {
    const transport = folderTransport(fakeTree());
    await expect(transport.read(4)).rejects.toThrow('Version 4 is not in the folder.');
  });
});
