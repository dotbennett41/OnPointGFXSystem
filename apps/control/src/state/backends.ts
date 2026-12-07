// Where the state document is kept. A backend moves text and knows nothing about its shape.

export interface StateBackend {
  readonly kind: 'folder' | 'browser' | 'memory';
  /** For the banner and the status bar, for example "Folder Program (OneDrive)". */
  readonly label: string;
  /** null when nothing has been saved yet. */
  read(): Promise<string | null>;
  write(text: string): Promise<void>;
  /** Keeps a copy of something unreadable, so it is never overwritten and lost. */
  setAside(text: string, reason: string): Promise<void>;
}

export function memoryBackend(
  initial: string | null = null,
  label = 'Memory',
): StateBackend & {
  text: string | null;
  aside: { reason: string; text: string }[];
} {
  const backend = {
    kind: 'memory' as const,
    label,
    text: initial,
    aside: [] as { reason: string; text: string }[],
    async read() {
      return backend.text;
    },
    async write(text: string) {
      backend.text = text;
    },
    async setAside(text: string, reason: string) {
      backend.aside.push({ reason, text });
    },
  };
  return backend;
}

// The parts of the File System Access API that are used, so tests can stand in for a folder.
export interface FileLike {
  text(): Promise<string>;
}
export interface WritableLike {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
export interface FileHandleLike {
  getFile(): Promise<FileLike>;
  createWritable(): Promise<WritableLike>;
}
export interface DirectoryHandleLike {
  readonly name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

function isNotFound(error: unknown): boolean {
  return (error as { name?: string } | null)?.name === 'NotFoundError';
}

/**
 * A file in a folder the person picked. The browser writes to a temporary copy and swaps it in when
 * the stream closes, so a crash mid-write leaves the old file whole.
 */
export function folderBackend(dir: DirectoryHandleLike, fileName: string): StateBackend {
  return {
    kind: 'folder',
    label: `Folder ${dir.name}`,
    async read() {
      try {
        const handle = await dir.getFileHandle(fileName);
        return await (await handle.getFile()).text();
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
    async write(text) {
      const handle = await dir.getFileHandle(fileName, { create: true });
      const out = await handle.createWritable();
      await out.write(text);
      await out.close();
    },
    async setAside(text, reason) {
      const safe = reason.replace(/[^a-z0-9]+/gi, '-').slice(0, 30);
      const name = `${fileName.replace(/\.json$/, '')}.unreadable-${Date.now()}-${safe}.json`;
      const handle = await dir.getFileHandle(name, { create: true });
      const out = await handle.createWritable();
      await out.write(text);
      await out.close();
    },
  };
}

const DB_NAME = 'extra-point';
const STORE = 'state';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

export function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const open = factory.open(DB_NAME, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains(STORE)) open.result.createObjectStore(STORE);
    };
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error ?? new Error('IndexedDB could not open'));
  });
}

/** The fallback when no folder is available: the browser's own storage. */
export function browserBackend(db: IDBDatabase, key: string): StateBackend {
  const store = (mode: IDBTransactionMode) => db.transaction(STORE, mode).objectStore(STORE);
  return {
    kind: 'browser',
    label: 'This browser only',
    async read() {
      const value = await request(store('readonly').get(key));
      return typeof value === 'string' ? value : null;
    },
    async write(text) {
      await request(store('readwrite').put(text, key));
    },
    async setAside(text, reason) {
      await request(store('readwrite').put(text, `${key}.unreadable-${Date.now()}-${reason}`));
    },
  };
}

/** Small helpers for the one thing besides state kept in the browser: the remembered folder. */
export async function getValue(db: IDBDatabase, key: string): Promise<unknown> {
  return request(db.transaction(STORE, 'readonly').objectStore(STORE).get(key));
}
export async function putValue(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  await request(db.transaction(STORE, 'readwrite').objectStore(STORE).put(value, key));
}
