import {
  browserBackend,
  folderBackend,
  getValue,
  openDatabase,
  putValue,
  type DirectoryHandleLike,
  type StateBackend,
} from './backends.ts';
import type { MachineInfo } from './schema.ts';
import { openStore, type Store } from './store.ts';

// Picks where the state lives. A folder the person chose is best (OneDrive keeps a copy); the
// browser's own storage is the fallback, with a banner. The browser remembers the folder between
// visits, but may ask again for permission, and only a click can answer that.

export interface PermissionHandle extends DirectoryHandleLike {
  queryPermission?(options: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(options: { mode: 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface ConnectDeps {
  indexedDB: IDBFactory;
  /** Absent in browsers without the File System Access API (Firefox, Safari). */
  showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<PermissionHandle>;
  storage: KeyValueStorage;
  randomId: () => string;
  /** Where the chosen folder is remembered. IndexedDB by default; tests pass their own. */
  handles?: HandleStore;
  now?: () => Date;
  log?: (line: string) => void;
}

export interface HandleStore {
  get(): Promise<PermissionHandle | undefined>;
  put(handle: PermissionHandle): Promise<void>;
}

function handleStore(deps: ConnectDeps, db: IDBDatabase): HandleStore {
  return (
    deps.handles ?? {
      get: async () => (await getValue(db, HANDLE_KEY)) as PermissionHandle | undefined,
      put: (handle) => putValue(db, HANDLE_KEY, handle),
    }
  );
}

const MACHINE_KEY = 'xp.machine';
const HANDLE_KEY = 'folder-handle';

export function machineInfo(deps: Pick<ConnectDeps, 'storage' | 'randomId'>): MachineInfo {
  const saved = deps.storage.getItem(MACHINE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as Partial<MachineInfo>;
      if (typeof parsed.id === 'string' && parsed.id) {
        return { id: parsed.id, name: typeof parsed.name === 'string' ? parsed.name : 'This PC' };
      }
    } catch {
      // A damaged entry is replaced below.
    }
  }
  const made = { id: deps.randomId(), name: 'This PC' };
  deps.storage.setItem(MACHINE_KEY, JSON.stringify(made));
  return made;
}

export function renameMachine(deps: Pick<ConnectDeps, 'storage' | 'randomId'>, name: string): void {
  const current = machineInfo(deps);
  deps.storage.setItem(MACHINE_KEY, JSON.stringify({ ...current, name: name.trim() || 'This PC' }));
}

const fileNameFor = (machine: MachineInfo) => `state-${machine.id}.json`;

export type FolderState = 'in-use' | 'needs-permission' | 'none' | 'unsupported';

export interface Connected {
  store: Store;
  /** Whether the state is in a folder, and if not, why not. */
  folder: FolderState;
  /** The folder itself when the state is in one: published episodes go beside the state file. */
  dir?: DirectoryHandleLike;
}

async function browserStore(deps: ConnectDeps, db: IDBDatabase, machine: MachineInfo) {
  return openStore({
    backend: browserBackend(db, fileNameFor(machine)),
    machine,
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.log ? { log: deps.log } : {}),
  });
}

/** Opens the state: the remembered folder when it is usable, else the browser's storage. */
export async function connectState(deps: ConnectDeps): Promise<Connected> {
  const machine = machineInfo(deps);
  const db = await openDatabase(deps.indexedDB);
  const remembered = await handleStore(deps, db).get();
  if (remembered) {
    let permission: string = 'denied';
    try {
      permission = (await remembered.queryPermission?.({ mode: 'readwrite' })) ?? 'denied';
    } catch {
      // A folder that was removed or moved answers with an error; treat it as gone.
    }
    if (permission === 'granted') {
      try {
        const backend = folderBackend(remembered, fileNameFor(machine));
        const store = await openStore({
          backend,
          machine,
          ...(deps.now ? { now: deps.now } : {}),
          ...(deps.log ? { log: deps.log } : {}),
        });
        return { store, folder: 'in-use', dir: remembered };
      } catch (error) {
        deps.log?.(`state: the remembered folder could not be read: ${String(error)}`);
      }
    }
    return { store: await browserStore(deps, db, machine), folder: 'needs-permission' };
  }
  return {
    store: await browserStore(deps, db, machine),
    folder: deps.showDirectoryPicker ? 'none' : 'unsupported',
  };
}

async function adopt(
  deps: ConnectDeps,
  current: Store,
  handle: PermissionHandle,
): Promise<Connected> {
  const machine = current.get().machine;
  const backend: StateBackend = folderBackend(handle, fileNameFor(machine));
  const existing = await backend.read();
  const store = await openStore({
    backend,
    machine,
    ...(deps.now ? { now: deps.now } : {}),
    ...(deps.log ? { log: deps.log } : {}),
  });
  // A new, empty folder takes what the person already did in the browser, so nothing is lost.
  if (existing === null) store.importText(current.exportText());
  await store.settled();
  return { store, folder: 'in-use', dir: handle };
}

/** The person picked a folder. Must be called from a click. */
export async function chooseFolder(deps: ConnectDeps, current: Store): Promise<Connected> {
  if (!deps.showDirectoryPicker) throw new Error('This browser cannot keep state in a folder.');
  const handle = await deps.showDirectoryPicker({ mode: 'readwrite' });
  const db = await openDatabase(deps.indexedDB);
  await handleStore(deps, db).put(handle);
  return adopt(deps, current, handle);
}

/** The remembered folder needs a click to be allowed again. Must be called from a click. */
export async function allowRememberedFolder(
  deps: ConnectDeps,
  current: Store,
): Promise<Connected | null> {
  const db = await openDatabase(deps.indexedDB);
  const remembered = await handleStore(deps, db).get();
  if (!remembered) return null;
  const permission = await remembered.requestPermission?.({ mode: 'readwrite' });
  if (permission !== 'granted') return null;
  return adopt(deps, current, remembered);
}
