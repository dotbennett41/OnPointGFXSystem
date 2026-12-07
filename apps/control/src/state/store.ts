import type { StateBackend } from './backends.ts';
import { emptyState, parseState, StateError, type MachineInfo, type StateDoc } from './schema.ts';

// The store keeps the state document in memory, tells listeners when it changes, and writes it to a
// backend on every change. Writes are queued one at a time and coalesced: if three changes land while
// a write is running, the next write holds all three. A failed write is shown, never swallowed, and
// is retried with the next change or by `retry()`.

export interface StoreStatus {
  /** Where the state is kept, for the banner. */
  where: string;
  kind: StateBackend['kind'];
  /** True while a change is not yet on disk. */
  dirty: boolean;
  /** The last write failed: the change is held in memory and the person should know. */
  error: string | null;
  /** Something the person should be told once, for example an unreadable file set aside. */
  notice: string | null;
  savedAt: string | null;
}

export interface Store {
  get(): StateDoc;
  /** Replace the state with the result of `change`. It may mutate its draft copy or return one. */
  update(change: (draft: StateDoc) => StateDoc | void): void;
  subscribe(listener: () => void): () => void;
  status(): StoreStatus;
  /** Resolves when everything changed so far is written (or has failed). */
  settled(): Promise<void>;
  retry(): Promise<void>;
  exportText(): string;
  /** Replaces the state with a file's contents. Throws StateError and changes nothing if it is bad. */
  importText(text: string): void;
  dismissNotice(): void;
}

export interface OpenOptions {
  backend: StateBackend;
  machine: MachineInfo;
  now?: () => Date;
  /** Told about a notice and any error as they happen (the log panel). */
  log?: (line: string) => void;
}

export async function openStore(options: OpenOptions): Promise<Store> {
  const { backend, machine } = options;
  const now = options.now ?? (() => new Date());
  const log = options.log ?? (() => {});

  let notice: string | null = null;
  let state: StateDoc;
  const text = await backend.read();
  if (text === null) {
    state = emptyState(machine, now());
  } else {
    try {
      state = parseState(text);
      // A file written by another PC's profile is still opened, and its machine name is kept.
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      await backend.setAside(text, 'unreadable');
      notice = `${reason} It was kept aside and a fresh state was started.`;
      log(`state: ${notice}`);
      state = emptyState(machine, now());
    }
  }

  const listeners = new Set<() => void>();
  let dirty = text === null || notice !== null;
  let error: string | null = null;
  let savedAt: string | null = text !== null && notice === null ? state.savedAt : null;
  let running: Promise<void> | null = null;

  const emit = () => {
    for (const l of [...listeners]) l();
  };

  // One run at a time. It keeps writing while there are changes, and clears `running` in the very
  // same step that finds nothing left to write, so a change made at that moment starts a new run
  // instead of finding a finished one still marked as running.
  async function flush(): Promise<void> {
    for (;;) {
      if (!dirty) {
        running = null;
        return;
      }
      dirty = false;
      const out: StateDoc = { ...state, savedAt: now().toISOString() };
      try {
        await Promise.resolve().then(() => backend.write(JSON.stringify(out, null, 2)));
        error = null;
        savedAt = out.savedAt;
      } catch (e) {
        dirty = true;
        error = `Could not save: ${e instanceof Error ? e.message : String(e)}. Changes are kept in this window.`;
        log(`state: ${error}`);
        running = null;
        emit();
        return;
      }
      emit();
    }
  }
  function schedule(): Promise<void> {
    // Only called when something is waiting to be written, so flush awaits before it can finish
    // and `running` is set before flush can clear it.
    running ??= flush();
    return running;
  }

  const store: Store = {
    get: () => state,
    update(change) {
      const draft = structuredClone(state);
      const next = change(draft) ?? draft;
      state = next;
      dirty = true;
      emit();
      void schedule();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    status: () => ({
      where: backend.label,
      kind: backend.kind,
      dirty,
      error,
      notice,
      savedAt,
    }),
    async settled() {
      // A write that failed leaves `dirty` set, and waiting on it again would only fail again.
      await (running ?? Promise.resolve());
    },
    async retry() {
      if (dirty) await schedule();
    },
    exportText: () => JSON.stringify({ ...state, savedAt: now().toISOString() }, null, 2),
    importText(imported) {
      const parsed = parseState(imported);
      // The file belongs to whoever exported it; this PC keeps its own identity.
      store.update(() => ({ ...parsed, machine: state.machine }));
    },
    dismissNotice() {
      notice = null;
      emit();
    },
  };
  if (dirty) void schedule();
  return store;
}

export { StateError };
