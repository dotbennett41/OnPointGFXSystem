import type { ControlLink, Graphic, LayerName } from '@extra-point/messaging';
import { resolveItem } from '../rundown/resolve.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { newItem } from '../rundown/item.ts';
import type { LiveItem } from './quickfix.ts';

// What the Live screen's keys and buttons do. Plain TypeScript with no page in it, so every key is
// tested directly. The key map is the plan's and does not change:
//
//   Enter          take the preview item; the preview moves to the next one
//   Esc            clear the layer of the last take
//   Shift+Esc      panic: cut every layer now
//   Up / Down      move the preview
//   digits, Enter  jump the preview to that item number (a bare Enter is a normal take)
//   U              update what is on air, in place, from the current rundown
//   B              toggle the corner bug
//   G              toggle the title-safe guide, in the preview only
//
// What is on air is read from the link, never remembered here, so a page that reloaded mid-show
// still knows. The one thing this keeps is which layer the last take was on, for Esc.

export interface DirectorState {
  /** Which item the preview shows. Equal to the item count when the rundown has run out. */
  index: number;
  /** Digits typed so far for a jump. */
  digits: string;
  lastLayer: LayerName | null;
  guide: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export interface Director {
  getState(): DirectorState;
  subscribe(listener: () => void): () => void;
  /** Move the preview to an item by position (0 based). */
  select(index: number): void;
  move(delta: number): void;
  take(): boolean;
  update(): boolean;
  clear(layer: LayerName): void;
  panic(): void;
  toggleBug(): void;
  toggleGuide(): void;
  /** Returns true when the key was used, so the page can stop the browser acting on it. */
  handleKey(event: KeyLike): boolean;
}

export interface KeyLike {
  key: string;
  shiftKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  target: unknown;
}

export interface DirectorDeps {
  link: ControlLink;
  /** The rundown as it is now, with quick fixes. Read on every action. */
  items: () => readonly LiveItem[];
  /** What B puts up. */
  bug: () => Graphic | null;
}

/** Typing in a field must never take or clear anything. */
function isTyping(target: unknown): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = el?.tagName?.toUpperCase();
  return (
    tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable === true
  );
}

/** Key order must not make two equal pieces of data look different. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

const LAYER_WORD: Record<LayerName, string> = {
  bug: 'bug',
  lower: 'lower third',
  full: 'full-screen',
};

export function createDirector(deps: DirectorDeps): Director {
  const { link } = deps;
  let state: DirectorState = { index: 0, digits: '', lastLayer: null, guide: false, message: null };
  const listeners = new Set<() => void>();
  const change = (next: Partial<DirectorState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };
  const ok = (text: string) => change({ message: { kind: 'ok', text } });
  const fail = (text: string) => change({ message: { kind: 'error', text } });
  const count = () => deps.items().length;
  const clamp = (i: number) => Math.max(0, Math.min(i, count()));
  const current = () => ({ ...state, index: clamp(state.index) });

  const NOT_SENT = 'Not sent: the output is not connected. Check the bridge.';

  const api: Director = {
    getState: current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    select: (index) => change({ index: clamp(index), digits: '' }),
    move: (delta) => change({ index: clamp(current().index + delta), digits: '' }),

    take() {
      const items = deps.items();
      const index = current().index;
      const item = items[index];
      if (!item) {
        fail(
          items.length === 0
            ? 'The rundown is empty. Build one on the Rundown screen.'
            : 'End of the rundown: nothing left to take. Press Up to pick an item.',
        );
        return false;
      }
      if (item.blank) {
        // Blank draws nothing: it takes the full-screen and lower graphics off, each with its own
        // exit, and leaves the screen transparent. The corner bug has its own key.
        const sent = [link.clear('full'), link.clear('lower')];
        if (sent.includes(false)) {
          fail(NOT_SENT);
          return false;
        }
        change({ lastLayer: null, index: Math.min(index + 1, items.length), digits: '' });
        ok('Screen cleared');
        return true;
      }
      if (!item.graphic || !item.layer) {
        fail(`Not taken: ${item.reasons[0]?.text ?? 'this item has no data to draw.'}`);
        return false;
      }
      if (!link.take(item.layer, item.graphic)) {
        fail(NOT_SENT);
        return false;
      }
      change({ lastLayer: item.layer, index: Math.min(index + 1, items.length), digits: '' });
      ok(`Taken: ${item.title}`);
      return true;
    },

    update() {
      const onAir = link.state().layers;
      let changed = 0;
      let sentAll = true;
      for (const layer of ['full', 'lower', 'bug'] as const) {
        const held = onAir[layer];
        if (!held) continue;
        const item = deps.items().find((i) => i.graphic?.id === held.id);
        if (!item?.graphic) continue;
        if (stable(item.graphic.data) === stable(held.data)) continue;
        if (link.update(layer, held.id, item.graphic.data)) changed += 1;
        else sentAll = false;
      }
      if (!sentAll) {
        fail(NOT_SENT);
        return false;
      }
      if (changed === 0) {
        fail('Nothing to update: what is on air already matches the rundown.');
        return false;
      }
      ok(`Updated ${changed} graphic${changed === 1 ? '' : 's'} on air`);
      return true;
    },

    clear(layer) {
      if (!link.clear(layer)) return fail(NOT_SENT);
      if (state.lastLayer === layer) change({ lastLayer: null });
      ok(`Cleared the ${LAYER_WORD[layer]} layer`);
    },

    panic() {
      if (!link.panic()) return fail(NOT_SENT);
      change({ lastLayer: null, digits: '' });
      ok('Panic: everything cut');
    },

    toggleBug() {
      if (link.state().layers.bug) {
        api.clear('bug');
        return;
      }
      const bug = deps.bug();
      if (!bug) return fail('There is no corner bug to show.');
      if (!link.take('bug', bug)) return fail(NOT_SENT);
      ok('Corner bug on');
    },

    toggleGuide() {
      change({ guide: !state.guide });
      ok(state.guide ? 'Title-safe guide on in the preview' : 'Title-safe guide off');
    },

    handleKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return false;
      const typing = isTyping(event.target);
      if (event.key === 'Escape') {
        if (event.shiftKey) {
          api.panic();
          return true;
        }
        if (typing) return false;
        if (state.digits) {
          change({ digits: '' });
          return true;
        }
        const layer = state.lastLayer;
        if (layer && link.state().layers[layer]) api.clear(layer);
        else fail('Nothing to clear: nothing taken from here is on air.');
        return true;
      }
      if (typing || event.repeat) return false;
      if (event.key === 'Enter') {
        if (state.digits) {
          const number = Number(state.digits);
          const total = count();
          if (number >= 1 && number <= total) {
            change({ index: number - 1, digits: '' });
            ok(`Preview: item ${number}`);
          } else {
            change({ digits: '' });
            fail(`There is no item ${number}. The rundown has ${total}.`);
          }
          return true;
        }
        api.take();
        return true;
      }
      if (/^[0-9]$/.test(event.key)) {
        change({ digits: (state.digits + event.key).slice(0, 3) });
        return true;
      }
      if (event.key === 'ArrowDown') {
        api.move(1);
        return true;
      }
      if (event.key === 'ArrowUp') {
        api.move(-1);
        return true;
      }
      const lower = event.key.toLowerCase();
      if (lower === 'u') {
        api.update();
        return true;
      }
      if (lower === 'b') {
        api.toggleBug();
        return true;
      }
      if (lower === 'g') {
        api.toggleGuide();
        return true;
      }
      return false;
    },
  };
  return api;
}

/** What B puts up: the first corner bug in the rundown that can be drawn, else the plain show bug. */
export function liveBug(items: readonly LiveItem[], env: RundownEnv | null): Graphic | null {
  const found = items.find((i) => i.graphic?.template === 'corner-bug');
  if (found?.graphic) return found.graphic;
  if (!env) return null;
  return resolveItem(newItem('bug', 'corner-bug', null), env).graphic;
}
