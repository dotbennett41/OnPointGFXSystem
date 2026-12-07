import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { browserBackend, folderBackend, memoryBackend, openDatabase } from './backends.ts';
import {
  allowRememberedFolder,
  chooseFolder,
  connectState,
  machineInfo,
  renameMachine,
  type ConnectDeps,
  type PermissionHandle,
} from './connect.ts';
import { emptyState, overridesOf, parseState, STATE_VERSION, StateError } from './schema.ts';
import { openStore } from './store.ts';

const machine = { id: 'pc1', name: 'Control room' };
const at = new Date('2026-12-07T15:00:00Z');
const now = () => at;

/** A folder in memory that behaves like the File System Access API where it matters. */
function fakeFolder(name = 'Program') {
  const files = new Map<string, string>();
  const failWrites = { on: false };
  const dir: PermissionHandle & { files: Map<string, string>; failWrites: { on: boolean } } = {
    name,
    files,
    failWrites,
    async getFileHandle(file, options) {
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
              if (failWrites.on) throw new Error('disk is full');
              buffer = data;
            },
            async close() {
              files.set(file, buffer);
            },
          };
        },
      };
    },
  };
  return dir;
}

describe('the state document', () => {
  it('an empty state parses back as it was written', () => {
    const doc = emptyState(machine, at);
    expect(parseState(JSON.stringify(doc))).toEqual(doc);
    expect(doc.version).toBe(STATE_VERSION);
  });

  it('keeps unknown rundown items as they are, so a newer item shape is not lost', () => {
    const doc = {
      ...emptyState(machine, at),
      rundowns: [
        {
          id: 'r1',
          name: 'Friday',
          createdAt: 'a',
          updatedAt: 'b',
          items: [{ id: 'i1', template: 'final-score', future: { x: 1 } }],
        },
      ],
    };
    expect(parseState(JSON.stringify(doc)).rundowns[0]!.items).toEqual(doc.rundowns[0]!.items);
  });

  it('overrides come out in the shape the schema package applies', () => {
    const doc = {
      ...emptyState(machine, at),
      overrides: [
        { path: 'players.a.displayName', value: 'A', scope: 'permanent' as const, week: null },
      ],
    };
    expect(overridesOf(doc)).toEqual({ version: 1, entries: doc.overrides });
  });

  it('says what is wrong with a file instead of a stack trace', () => {
    expect(() => parseState('not json')).toThrow(/not valid JSON/);
    expect(() => parseState('[]')).toThrow(/not a state document/);
    expect(() => parseState('{}')).toThrow(/no version/);
    expect(() => parseState(JSON.stringify({ version: 99 }))).toThrow(/newer than this app/);
    const bad = { ...emptyState(machine, at), rundowns: 'nope' };
    expect(() => parseState(JSON.stringify(bad))).toThrow(/rundowns/);
    expect(() => parseState('{}')).toThrow(StateError);
  });
});

describe('the store', () => {
  it('starts empty and writes the empty state at once', async () => {
    const backend = memoryBackend();
    const store = await openStore({ backend, machine, now });
    await store.settled();
    expect(parseState(backend.text!).machine).toEqual(machine);
    expect(store.status()).toMatchObject({ dirty: false, error: null, kind: 'memory' });
  });

  it('writes on every change and tells listeners', async () => {
    const backend = memoryBackend();
    const store = await openStore({ backend, machine, now });
    let calls = 0;
    store.subscribe(() => calls++);
    store.update((d) => {
      d.activeRundownId = 'r1';
    });
    expect(store.get().activeRundownId).toBe('r1');
    expect(store.status().dirty).toBe(true);
    await store.settled();
    expect(parseState(backend.text!).activeRundownId).toBe('r1');
    expect(store.status().dirty).toBe(false);
    expect(calls).toBeGreaterThan(0);
  });

  it('a change made while a write runs is written too, in one more write', async () => {
    const backend = memoryBackend();
    let writes = 0;
    const slow = {
      ...backend,
      async write(text: string) {
        writes++;
        await new Promise((r) => setTimeout(r, 5));
        await backend.write(text);
      },
    };
    const store = await openStore({ backend: slow, machine, now });
    await store.settled();
    writes = 0;
    store.update((d) => {
      d.activeRundownId = 'a';
    });
    store.update((d) => {
      d.activeRundownId = 'b';
    });
    store.update((d) => {
      d.activeRundownId = 'c';
    });
    await store.settled();
    expect(parseState(backend.text!).activeRundownId).toBe('c');
    expect(writes).toBeLessThanOrEqual(2);
  });

  it('opens what was saved before', async () => {
    const backend = memoryBackend();
    const first = await openStore({ backend, machine, now });
    first.update((d) => {
      d.snapshot = { week: '2026-W49', pulledAt: null };
    });
    await first.settled();
    const second = await openStore({ backend, machine, now });
    expect(second.get().snapshot).toEqual({ week: '2026-W49', pulledAt: null });
  });

  it('a failed save is shown, the change stays in memory, and the next try saves it', async () => {
    const folder = fakeFolder();
    const log: string[] = [];
    const store = await openStore({
      backend: folderBackend(folder, 'state.json'),
      machine,
      now,
      log: (l) => log.push(l),
    });
    await store.settled();
    folder.failWrites.on = true;
    store.update((d) => {
      d.activeRundownId = 'r1';
    });
    await store.settled();
    expect(store.status().error).toMatch(/Could not save: disk is full/);
    expect(store.status().dirty).toBe(true);
    expect(store.get().activeRundownId).toBe('r1');
    expect(log.join()).toContain('disk is full');
    folder.failWrites.on = false;
    await store.retry();
    expect(store.status()).toMatchObject({ error: null, dirty: false });
    expect(parseState(folder.files.get('state.json')!).activeRundownId).toBe('r1');
  });

  it('a file it cannot read is kept aside, never overwritten, and the person is told', async () => {
    const backend = memoryBackend('{"version": 1, "broken": true');
    const store = await openStore({ backend, machine, now });
    await store.settled();
    expect(backend.aside).toHaveLength(1);
    expect(backend.aside[0]!.text).toBe('{"version": 1, "broken": true');
    expect(store.status().notice).toMatch(/not valid JSON.*kept aside/);
    expect(store.get().rundowns).toEqual([]);
    store.dismissNotice();
    expect(store.status().notice).toBeNull();
  });

  it('a file from a newer app is also kept aside and not cut down', async () => {
    const backend = memoryBackend(JSON.stringify({ version: STATE_VERSION + 1, extra: 1 }));
    const store = await openStore({ backend, machine, now });
    expect(backend.aside).toHaveLength(1);
    expect(store.status().notice).toMatch(/newer than this app/);
  });

  it('exports and imports, keeping this PC as itself', async () => {
    const a = await openStore({ backend: memoryBackend(), machine, now });
    a.update((d) => {
      d.activeRundownId = 'r9';
    });
    const b = await openStore({
      backend: memoryBackend(),
      machine: { id: 'pc2', name: 'Build room' },
      now,
    });
    b.importText(a.exportText());
    expect(b.get().activeRundownId).toBe('r9');
    expect(b.get().machine).toEqual({ id: 'pc2', name: 'Build room' });
    expect(() => b.importText('nonsense')).toThrow(StateError);
    expect(b.get().activeRundownId).toBe('r9');
  });
});

describe('the file backend', () => {
  it('reads nothing from a new folder, then what it wrote', async () => {
    const backend = folderBackend(fakeFolder('OneDrive'), 'state.json');
    expect(backend.label).toBe('Folder OneDrive');
    expect(await backend.read()).toBeNull();
    await backend.write('{"a":1}');
    expect(await backend.read()).toBe('{"a":1}');
  });

  it('sets aside an unreadable file under a name that cannot clash', async () => {
    const folder = fakeFolder();
    const backend = folderBackend(folder, 'state-pc1.json');
    await backend.setAside('junk', 'unreadable');
    const names = [...folder.files.keys()];
    expect(names).toHaveLength(1);
    expect(names[0]).toMatch(/^state-pc1\.unreadable-\d+-unreadable\.json$/);
  });
});

describe('connecting', () => {
  function deps(extra: Partial<ConnectDeps> = {}): ConnectDeps & { local: Map<string, string> } {
    const local = new Map<string, string>();
    let n = 0;
    let kept: PermissionHandle | undefined;
    return {
      handles: {
        get: async () => kept,
        put: async (h) => void (kept = h),
      },
      indexedDB: new IDBFactory(),
      storage: {
        getItem: (k) => local.get(k) ?? null,
        setItem: (k, v) => void local.set(k, v),
      },
      randomId: () => `id${++n}`,
      now,
      local,
      ...extra,
    };
  }

  it('gives a PC one identity and keeps it', () => {
    const d = deps();
    expect(machineInfo(d)).toEqual({ id: 'id1', name: 'This PC' });
    renameMachine(d, ' Control room ');
    expect(machineInfo(d)).toEqual({ id: 'id1', name: 'Control room' });
    d.local.set('xp.machine', '{broken');
    expect(machineInfo(d).id).toBe('id2');
  });

  it('with no folder yet, uses the browser and says a folder can be picked', async () => {
    const d = deps({ showDirectoryPicker: async () => fakeFolder() });
    const { store, folder } = await connectState(d);
    expect(folder).toBe('none');
    expect(store.status().kind).toBe('browser');
  });

  it('in a browser that cannot pick a folder, says so', async () => {
    expect((await connectState(deps())).folder).toBe('unsupported');
  });

  it('the browser fallback keeps state across visits', async () => {
    const d = deps();
    const first = await connectState(d);
    first.store.update((s) => {
      s.activeRundownId = 'r1';
    });
    await first.store.settled();
    const second = await connectState(d);
    expect(second.store.get().activeRundownId).toBe('r1');
  });

  it('picking a folder moves the work done so far into it, once', async () => {
    const folder = fakeFolder();
    const d = deps({ showDirectoryPicker: async () => folder });
    const first = await connectState(d);
    first.store.update((s) => {
      s.activeRundownId = 'r1';
    });
    await first.store.settled();
    const chosen = await chooseFolder(d, first.store);
    expect(chosen.folder).toBe('in-use');
    expect(chosen.store.get().activeRundownId).toBe('r1');
    const file = [...folder.files.keys()][0]!;
    expect(file).toBe('state-id1.json');
    expect(parseState(folder.files.get(file)!).activeRundownId).toBe('r1');
  });

  it('an existing state file in the chosen folder wins over the browser copy', async () => {
    const folder = fakeFolder();
    const d = deps({ showDirectoryPicker: async () => folder });
    const seed = await openStore({
      backend: folderBackend(folder, 'state-id1.json'),
      machine: { id: 'id1', name: 'x' },
      now,
    });
    seed.update((s) => {
      s.activeRundownId = 'from-folder';
    });
    await seed.settled();
    const first = await connectState(d);
    first.store.update((s) => {
      s.activeRundownId = 'from-browser';
    });
    const chosen = await chooseFolder(d, first.store);
    expect(chosen.store.get().activeRundownId).toBe('from-folder');
  });

  it('a remembered folder is used on the next visit when the browser still allows it', async () => {
    const folder = Object.assign(fakeFolder(), { queryPermission: async () => 'granted' as const });
    const d = deps({ showDirectoryPicker: async () => folder });
    const first = await connectState(d);
    first.store.update((s) => {
      s.activeRundownId = 'r1';
    });
    await chooseFolder(d, first.store);
    const next = await connectState(d);
    expect(next.folder).toBe('in-use');
    expect(next.store.get().activeRundownId).toBe('r1');
  });

  it('a remembered folder that needs permission falls back to the browser until a click allows it', async () => {
    let permission: 'granted' | 'prompt' = 'granted';
    const folder = Object.assign(fakeFolder(), {
      queryPermission: async () => permission,
      requestPermission: async () => (permission = 'granted'),
    });
    const d = deps({ showDirectoryPicker: async () => folder });
    const first = await connectState(d);
    first.store.update((s) => {
      s.activeRundownId = 'r1';
    });
    await chooseFolder(d, first.store);

    permission = 'prompt';
    const next = await connectState(d);
    expect(next.folder).toBe('needs-permission');
    expect(next.store.status().kind).toBe('browser');

    const allowed = await allowRememberedFolder(d, next.store);
    expect(allowed?.folder).toBe('in-use');
    expect(allowed?.store.get().activeRundownId).toBe('r1');
  });

  it('a refused permission or a vanished folder leaves the browser state in use', async () => {
    const folder = Object.assign(fakeFolder(), {
      queryPermission: async () => {
        throw new Error('gone');
      },
      requestPermission: async () => 'denied' as const,
    });
    const d = deps({ showDirectoryPicker: async () => folder });
    const first = await connectState(d);
    await chooseFolder(d, first.store);
    const next = await connectState(d);
    expect(next.folder).toBe('needs-permission');
    expect(await allowRememberedFolder(d, next.store)).toBeNull();
  });
});

describe('the browser backend', () => {
  it('round-trips text and sets aside an unreadable copy', async () => {
    const db = await openDatabase(new IDBFactory());
    const backend = browserBackend(db, 'state-pc1.json');
    expect(await backend.read()).toBeNull();
    await backend.write('hello');
    expect(await backend.read()).toBe('hello');
    await backend.setAside('junk', 'unreadable');
    expect(await backend.read()).toBe('hello');
  });
});
