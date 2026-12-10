import { createControlLink, createMemoryHub, createOutputLink } from '@extra-point/messaging';
import { SeasonData, Snapshot } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { RundownEnv } from '../rundown/env.ts';
import { newBlank, newItem, type RundownItem } from '../rundown/item.ts';
import { KINDS } from '../rundown/kinds.ts';
import { memoryBackend, openStore } from '../state/index.ts';
import { createDirector, liveBug, type Director, type KeyLike } from './director.ts';
import {
  clearQuickFixes,
  dataFields,
  removeQuickFix,
  resolveLive,
  setQuickFix,
  type LiveItem,
} from './quickfix.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const env: RundownEnv = {
  season,
  snapshot,
  timezone: 'America/Chicago',
  assetUrl: (p) => `../data/${p}`,
  showLogo: '../logo.svg',
  sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
};

const finalScore = (id: string): RundownItem =>
  newItem(id, 'final-score', 'mbb', KINDS['final-score']!.defaults(env, 'mbb'));
const lower = (id: string, name: string): RundownItem =>
  newItem(id, 'lower-third-name', null, {}, { name, title: 'Play-by-play' });
const bugItem = (id: string): RundownItem => newItem(id, 'corner-bug', null);
const blank = (id: string): RundownItem => newItem(id, 'lower-third-name', null);

describe('resolveLive and quick fixes', () => {
  it('applies a typed-text fix and marks the item', () => {
    const item = lower('a', 'Sam Rivera');
    const plain = resolveLive(item, env, []);
    expect(plain.fixed).toBe(false);
    const fixed = resolveLive(item, env, [
      { id: 'q', itemId: 'a', field: 'text.name', value: 'Samuel Rivera', at: '' },
    ]);
    expect(fixed.fixed).toBe(true);
    expect((fixed.graphic?.data as { name: string }).name).toBe('Samuel Rivera');
    // The item itself is untouched.
    expect(item.text['name']).toBe('Sam Rivera');
  });

  it('applies a fix to one data field and checks the result against the template', () => {
    const item = finalScore('f');
    const data = resolveLive(item, env, []).graphic!.data;
    const fields = dataFields(data);
    expect(fields.map((f) => f.path)).toContain('home.name');
    const fixed = resolveLive(item, env, [
      { id: 'q', itemId: 'f', field: 'data.home.name', value: 'Hilltoppers', at: '' },
    ]);
    expect((fixed.graphic?.data as { home: { name: string } }).home.name).toBe('Hilltoppers');
    expect(fixed.fixed).toBe(true);
  });

  it('does not offer pictures, colors or addresses as fields', () => {
    const paths = dataFields(resolveLive(finalScore('f'), env, []).graphic!.data).map(
      (f) => f.path,
    );
    expect(paths.some((p) => /logo|color|primary/i.test(p))).toBe(false);
  });

  it('keeps the item and says so when a fix points at data that is not there', () => {
    const fixed = resolveLive(finalScore('f'), env, [
      { id: 'q', itemId: 'f', field: 'data.home.nope', value: 'x', at: '' },
    ]);
    expect(fixed.graphic).not.toBeNull();
    expect(fixed.ignored).toEqual(['home › nope']);
    expect(fixed.status).toBe('warning');
    expect(fixed.reasons.at(-1)?.text).toMatch(/quick fix could not be applied/);
  });

  it('only touches the item it names', () => {
    const other = resolveLive(lower('b', 'Pat Lee'), env, [
      { id: 'q', itemId: 'a', field: 'text.name', value: 'Changed', at: '' },
    ]);
    expect(other.fixed).toBe(false);
    expect((other.graphic?.data as { name: string }).name).toBe('Pat Lee');
  });

  it('stores one fix per field, removes it, and clears them all', async () => {
    const store = await openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });
    let n = 0;
    const options = { newId: () => `q${++n}`, now: () => new Date('2026-12-07T12:00:00Z') };
    setQuickFix(store, 'a', 'text.name', 'One', options);
    setQuickFix(store, 'a', 'text.name', 'Two', options);
    setQuickFix(store, 'a', 'text.title', 'Host', options);
    expect(store.get().quickFixes.map((f) => [f.field, f.value])).toEqual([
      ['text.name', 'Two'],
      ['text.title', 'Host'],
    ]);
    removeQuickFix(store, 'a', 'text.name');
    expect(store.get().quickFixes).toHaveLength(1);
    clearQuickFixes(store);
    expect(store.get().quickFixes).toEqual([]);
  });
});

describe('the director: the key map', () => {
  let hub: ReturnType<typeof createMemoryHub>;
  let link: ReturnType<typeof createControlLink>;
  let items: LiveItem[];
  let calls: string[];
  let director: Director;
  const live = (list: RundownItem[], fixes: Parameters<typeof resolveLive>[2] = []) =>
    (items = list.map((i) => resolveLive(i, env, fixes)));
  const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
    key: k,
    shiftKey: false,
    target: { tagName: 'BODY' },
    ...extra,
  });
  const press = async (k: string, extra: Partial<KeyLike> = {}) => {
    const used = director.handleKey(key(k, extra));
    await vi.advanceTimersByTimeAsync(0);
    return used;
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    hub = createMemoryHub();
    link = createControlLink({ transport: hub.connect() });
    calls = [];
    createOutputLink({
      transport: hub.connect(),
      handlers: {
        take: (layer, g) => calls.push(`take ${layer} ${g.id}`),
        update: (layer, id) => calls.push(`update ${layer} ${id}`),
        clear: (layer) => calls.push(`clear ${layer}`),
        panic: () => calls.push('panic'),
      },
    });
    live([finalScore('one'), lower('two', 'Sam Rivera'), finalScore('three'), bugItem('four')]);
    director = createDirector({ link, items: () => items, bug: () => liveBug(items, env) });
    await vi.advanceTimersByTimeAsync(0);
    calls.length = 0;
  });
  afterEach(() => vi.useRealTimers());

  it('Enter takes the preview item and the preview moves to the next one', async () => {
    expect(director.getState().index).toBe(0);
    expect(await press('Enter')).toBe(true);
    expect(calls).toEqual(['take full final-score:one']);
    expect(director.getState().index).toBe(1);
    expect(director.getState().lastLayer).toBe('full');
    expect(director.getState().message?.text).toBe(`Taken: ${items[0]!.title}`);
  });

  it('runs off the end of the rundown without taking the last item twice', async () => {
    director.select(3);
    await press('Enter');
    expect(director.getState().index).toBe(4);
    calls.length = 0;
    await press('Enter');
    expect(calls).toEqual([]);
    expect(director.getState().message?.text).toMatch(/End of the rundown/);
  });

  it('Up and Down move the preview and stop at the ends', async () => {
    await press('ArrowDown');
    await press('ArrowDown');
    expect(director.getState().index).toBe(2);
    await press('ArrowUp');
    expect(director.getState().index).toBe(1);
    await press('ArrowUp');
    await press('ArrowUp');
    expect(director.getState().index).toBe(0);
    for (let i = 0; i < 10; i += 1) await press('ArrowDown');
    expect(director.getState().index).toBe(4);
  });

  it('digits then Enter jump the preview and do not take; a bare Enter takes', async () => {
    await press('3');
    expect(director.getState().digits).toBe('3');
    await press('Enter');
    expect(director.getState()).toMatchObject({ index: 2, digits: '' });
    expect(calls).toEqual([]);
    await press('Enter');
    expect(calls).toEqual(['take full final-score:three']);
  });

  it('a jump to an item that does not exist says so and moves nothing', async () => {
    await press('9');
    await press('9');
    await press('Enter');
    expect(director.getState().index).toBe(0);
    expect(director.getState().message).toEqual({
      kind: 'error',
      text: 'There is no item 99. The rundown has 4.',
    });
    expect(calls).toEqual([]);
  });

  it('Esc with digits typed drops the digits and clears nothing', async () => {
    await press('Enter');
    calls.length = 0;
    await press('2');
    await press('Escape');
    expect(director.getState().digits).toBe('');
    expect(calls).toEqual([]);
  });

  it('Esc clears the layer of the last take, once', async () => {
    await press('Enter'); // full
    await press('Enter'); // lower
    calls.length = 0;
    await press('Escape');
    expect(calls).toEqual(['clear lower']);
    expect(director.getState().lastLayer).toBeNull();
    await press('Escape');
    expect(calls).toEqual(['clear lower']);
    expect(director.getState().message?.kind).toBe('error');
  });

  it('a full-screen take clears the lower layer; a lower take leaves the full one', async () => {
    await press('Enter'); // full
    await press('Enter'); // lower over full
    expect(link.state().layers.full?.id).toBe('final-score:one');
    expect(link.state().layers.lower).not.toBeNull();
    await press('Enter'); // full again: lower goes
    expect(link.state().layers.lower).toBeNull();
  });

  it('a Blank item clears the full-screen and lower layers, keeps the bug, and moves on', async () => {
    live([finalScore('one'), lower('two', 'Sam Rivera'), newBlank('gap'), finalScore('three')]);
    await press('B'); // the corner bug is on
    await press('Enter'); // full
    await press('Enter'); // lower over it
    calls.length = 0;
    expect(director.getState().index).toBe(2);
    expect(await press('Enter')).toBe(true);
    expect(calls).toEqual(['clear full', 'clear lower']);
    expect(link.state().layers.full).toBeNull();
    expect(link.state().layers.lower).toBeNull();
    expect(link.state().layers.bug).not.toBeNull();
    expect(director.getState().index).toBe(3);
    expect(director.getState().lastLayer).toBeNull();
    expect(director.getState().message?.text).toBe('Screen cleared');
  });

  it('a Blank with nothing on air still goes by without an error', async () => {
    live([newBlank('gap'), finalScore('one')]);
    calls.length = 0;
    expect(await press('Enter')).toBe(true);
    expect(director.getState().message?.kind).not.toBe('error');
    expect(director.getState().index).toBe(1);
  });

  it('Shift+Esc cuts everything, from any state, even in a text box', async () => {
    await press('Enter');
    await press('Enter');
    calls.length = 0;
    director.handleKey(key('Escape', { shiftKey: true, target: { tagName: 'INPUT' } }));
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual(['panic']);
    expect(link.state().layers).toEqual({ bug: null, lower: null, full: null });
    expect(director.getState().lastLayer).toBeNull();
  });

  it('Shift+Esc with nothing on air still works', async () => {
    expect(await press('Escape', { shiftKey: true })).toBe(true);
    expect(calls).toEqual(['panic']);
  });

  it('B toggles the corner bug on and off, independent of the other layers', async () => {
    await press('Enter');
    calls.length = 0;
    await press('b');
    expect(calls).toEqual(['take bug corner-bug:four']);
    await press('B');
    expect(calls).toEqual(['take bug corner-bug:four', 'clear bug']);
    expect(link.state().layers.full).not.toBeNull();
  });

  it('B uses a plain show bug when the rundown has none', async () => {
    live([finalScore('one')]);
    await press('b');
    expect(link.state().layers.bug?.template).toBe('corner-bug');
  });

  it('G toggles the guide for the preview only: nothing is sent to air', async () => {
    await press('g');
    expect(director.getState().guide).toBe(true);
    await press('g');
    expect(director.getState().guide).toBe(false);
    expect(calls).toEqual([]);
  });

  it('U updates what is on air from the rundown, and only what changed', async () => {
    await press('Enter');
    await press('u');
    expect(director.getState().message?.text).toMatch(/Nothing to update/);
    calls.length = 0;
    live(
      [finalScore('one'), lower('two', 'Sam Rivera'), finalScore('three'), bugItem('four')],
      [{ id: 'q', itemId: 'one', field: 'data.home.name', value: 'Hilltoppers', at: '' }],
    );
    await press('u');
    expect(calls).toEqual(['update full final-score:one']);
    expect((link.state().layers.full?.data as { home: { name: string } }).home.name).toBe(
      'Hilltoppers',
    );
    expect(director.getState().message?.text).toBe('Updated 1 graphic on air');
  });

  it('U never puts a new graphic on air', async () => {
    live(
      [finalScore('one')],
      [{ id: 'q', itemId: 'one', field: 'data.home.name', value: 'X', at: '' }],
    );
    await press('u');
    expect(calls).toEqual([]);
    expect(link.state().layers.full).toBeNull();
  });

  it('refuses a blocked item with its reason and stays on it', async () => {
    live([blank('x'), lower('two', 'Sam Rivera')]);
    await press('Enter');
    expect(calls).toEqual([]);
    expect(director.getState().index).toBe(0);
    expect(director.getState().message).toEqual({
      kind: 'error',
      text: 'Not taken: Type the text first.',
    });
  });

  it('keys typed in a text box do nothing, and Esc in one is left to the page', async () => {
    const typing = { target: { tagName: 'INPUT' } };
    for (const k of ['Enter', 'u', 'b', 'g', '5', 'ArrowDown']) {
      expect(director.handleKey(key(k, typing))).toBe(false);
    }
    expect(director.handleKey(key('Escape', typing))).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([]);
    expect(director.getState().index).toBe(0);
  });

  it('ignores held keys and shortcuts', async () => {
    expect(director.handleKey(key('Enter', { repeat: true }))).toBe(false);
    expect(director.handleKey(key('u', { ctrlKey: true }))).toBe(false);
    expect(director.handleKey(key('Enter', { metaKey: true }))).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toEqual([]);
  });

  it('says so when the output is not connected, and moves nothing', async () => {
    const lonely = createControlLink({ transport: createMemoryHub().connect() });
    const stuck = createDirector({ link: lonely, items: () => items, bug: () => null });
    // The memory transport is open; force the closed case through the link.
    vi.spyOn(lonely, 'take').mockReturnValue(false);
    expect(stuck.take()).toBe(false);
    expect(stuck.getState().index).toBe(0);
    expect(stuck.getState().message?.text).toMatch(/output is not connected/);
  });

  it('works with an empty rundown: panic and clear still act', async () => {
    live([]);
    expect(await press('Enter')).toBe(true);
    expect(director.getState().message?.text).toMatch(/rundown is empty/);
    await press('Escape', { shiftKey: true });
    expect(calls).toEqual(['panic']);
  });

  it('keeps the preview inside the rundown when items are removed', async () => {
    director.select(3);
    live([finalScore('one')]);
    expect(director.getState().index).toBe(1);
  });

  it('panic leaves nothing on any layer after a take on each', async () => {
    director.select(3);
    await press('b');
    director.select(0);
    await press('Enter');
    await press('Enter');
    expect(Object.values(link.state().layers).every((l) => l !== null)).toBe(true);
    await press('Escape', { shiftKey: true });
    expect(link.state().layers).toEqual({ bug: null, lower: null, full: null });
  });
});
