import type { Sport } from '@extra-point/schema';
import type { Store } from '../state/index.ts';
import type { RundownRecord } from '../state/index.ts';
import { RundownItem, newBlank } from './item.ts';

// Editing the active rundown: add, duplicate, delete, reorder, change. Every edit that changes the
// item list can be undone, one step at a time, which is what "delete with undo" needs and also
// catches a slipped drag. The undo history lives in memory only: it is gone after a reload, which
// is fine because the state file already holds the result.

export interface Editor {
  rundowns(): RundownRecord[];
  activeId(): string | null;
  /** The active rundown's items. Items that do not parse are left in the file and counted. */
  items(): RundownItem[];
  unreadable(): number;
  create(name: string, items?: RundownItem[]): string;
  setActive(id: string): void;
  rename(id: string, name: string): void;
  add(item: RundownItem, afterId?: string | null, options?: { blankId?: string }): void;
  /** A copy just after the original, optionally with a change made in the same step. */
  duplicate(id: string, patch?: Partial<Omit<RundownItem, 'id' | 'template'>>): string | null;
  /** Makes the item another kind of graphic, in place, as one undo step. */
  retemplate(
    id: string,
    to: { template: string; sport: Sport | null; params: Record<string, unknown> },
  ): boolean;
  remove(id: string): boolean;
  move(id: string, toIndex: number): boolean;
  /**
   * `coalesce` folds a run of edits to one item into one undo step, for typing: undo then goes back
   * to before the person started typing, not one letter.
   */
  update(
    id: string,
    patch: Partial<Omit<RundownItem, 'id' | 'template'>>,
    options?: { coalesce?: boolean },
  ): boolean;
  undo(): string | null;
  /** Whether adding a graphic also adds a Blank after it. */
  blankAfterNew(): boolean;
  setBlankAfterNew(on: boolean): void;
  /** What the next undo would undo, for the button label ("Undo delete"). */
  undoLabel(): string | null;
  /** Puts back what the last undo took away. Any new edit clears what could be redone. */
  redo(): string | null;
  redoLabel(): string | null;
}

export interface EditorOptions {
  newId: () => string;
  now?: () => Date;
}

const HISTORY = 50;

export function createEditor(store: Store, options: EditorOptions): Editor {
  const now = options.now ?? (() => new Date());
  const history: { label: string; rundownId: string; items: unknown[]; key?: string }[] = [];
  // What undo took away, newest last. A new edit starts a new future, so it empties this.
  const undone: { label: string; rundownId: string; items: unknown[] }[] = [];

  const activeRecord = (): RundownRecord | null => {
    const doc = store.get();
    return doc.rundowns.find((r) => r.id === doc.activeRundownId) ?? null;
  };

  function edit(
    label: string,
    change: (items: unknown[]) => unknown[] | null,
    key?: string,
  ): boolean {
    const record = activeRecord();
    if (!record) return false;
    const next = change([...record.items]);
    if (next === null) return false;
    undone.length = 0;
    const last = history.at(-1);
    if (!(key && last?.key === key && last.rundownId === record.id)) {
      history.push({ label, rundownId: record.id, items: record.items, ...(key ? { key } : {}) });
      if (history.length > HISTORY) history.shift();
    }
    store.update((doc) => {
      const target = doc.rundowns.find((r) => r.id === record.id)!;
      target.items = next;
      target.updatedAt = now().toISOString();
    });
    return true;
  }

  const idOf = (raw: unknown) => (raw as { id?: unknown } | null)?.id;
  const indexOf = (items: unknown[], id: string) => items.findIndex((i) => idOf(i) === id);

  return {
    rundowns: () => store.get().rundowns,
    activeId: () => store.get().activeRundownId,
    items() {
      const out: RundownItem[] = [];
      for (const raw of activeRecord()?.items ?? []) {
        const parsed = RundownItem.safeParse(raw);
        if (parsed.success) out.push(parsed.data);
      }
      return out;
    },
    unreadable() {
      return (activeRecord()?.items ?? []).filter((raw) => !RundownItem.safeParse(raw).success)
        .length;
    },
    create(name, items = []) {
      const id = options.newId();
      const at = now().toISOString();
      store.update((doc) => {
        doc.rundowns.push({ id, name, createdAt: at, updatedAt: at, items });
        doc.activeRundownId = id;
      });
      return id;
    },
    setActive(id) {
      if (!store.get().rundowns.some((r) => r.id === id)) return;
      store.update((doc) => {
        doc.activeRundownId = id;
      });
    },
    rename(id, name) {
      store.update((doc) => {
        const target = doc.rundowns.find((r) => r.id === id);
        if (target) target.name = name;
      });
    },
    add(item, afterId = null, addOptions = {}) {
      edit('add', (items) => {
        const at = afterId ? indexOf(items, afterId) : -1;
        // A Blank after it, in the same undo step, so the operator can keep pressing Enter and
        // end each graphic on a clean screen.
        const added = addOptions.blankId ? [item, newBlank(addOptions.blankId)] : [item];
        items.splice(at === -1 ? items.length : at + 1, 0, ...added);
        return items;
      });
    },
    duplicate(id, patch) {
      const copyId = options.newId();
      const done = edit('duplicate', (items) => {
        const at = indexOf(items, id);
        if (at === -1) return null;
        items.splice(at + 1, 0, { ...structuredClone(items[at] as object), ...patch, id: copyId });
        return items;
      });
      return done ? copyId : null;
    },
    retemplate(id, to) {
      return edit('change graphic', (items) => {
        const at = indexOf(items, id);
        if (at === -1) return null;
        // What was typed stays (a name is still a name); what was hidden does not carry over.
        items[at] = { ...(items[at] as object), ...to, hidden: [] };
        return items;
      });
    },
    remove(id) {
      return edit('delete', (items) => {
        const at = indexOf(items, id);
        if (at === -1) return null;
        items.splice(at, 1);
        return items;
      });
    },
    move(id, toIndex) {
      return edit('move', (items) => {
        const from = indexOf(items, id);
        if (from === -1) return null;
        const to = Math.min(Math.max(toIndex, 0), items.length - 1);
        if (to === from) return null;
        const [moved] = items.splice(from, 1);
        items.splice(to, 0, moved);
        return items;
      });
    },
    update(id, patch, options) {
      return edit(
        'change',
        (items) => {
          const at = indexOf(items, id);
          if (at === -1) return null;
          items[at] = { ...(items[at] as object), ...patch };
          return items;
        },
        options?.coalesce ? `change:${id}` : undefined,
      );
    },
    blankAfterNew: () => store.get().settings.blankAfterNew,
    setBlankAfterNew(on) {
      store.update((doc) => {
        doc.settings.blankAfterNew = on;
      });
    },
    undo() {
      const last = history.pop();
      if (!last) return null;
      const before = store.get().rundowns.find((r) => r.id === last.rundownId);
      if (before)
        undone.push({ label: last.label, rundownId: last.rundownId, items: before.items });
      store.update((doc) => {
        const target = doc.rundowns.find((r) => r.id === last.rundownId);
        if (target) {
          target.items = last.items;
          target.updatedAt = now().toISOString();
        }
      });
      return last.label;
    },
    undoLabel: () => history.at(-1)?.label ?? null,
    redo() {
      const next = undone.pop();
      if (!next) return null;
      const before = store.get().rundowns.find((r) => r.id === next.rundownId);
      if (before)
        history.push({ label: next.label, rundownId: next.rundownId, items: before.items });
      store.update((doc) => {
        const target = doc.rundowns.find((r) => r.id === next.rundownId);
        if (target) {
          target.items = next.items;
          target.updatedAt = now().toISOString();
        }
      });
      return next.label;
    },
    redoLabel: () => undone.at(-1)?.label ?? null,
  };
}
