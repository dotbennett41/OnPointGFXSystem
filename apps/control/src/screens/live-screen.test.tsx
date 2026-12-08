// @vitest-environment happy-dom
import { createControlLink, createMemoryHub, createOutputLink } from '@extra-point/messaging';
import { SeasonData, Snapshot } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { LoadedData } from '../data.ts';
import { createDirector, liveBug, resolveLive, type LiveItem } from '../live/index.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { newItem, type RundownItem } from '../rundown/item.ts';
import { KINDS } from '../rundown/kinds.ts';
import { memoryBackend, openStore, type Store } from '../state/index.ts';
import { LiveScreen } from './live.tsx';

// The two frames are other pages; they are drawn and checked in the browser tests.
vi.mock('./thumb.tsx', () => ({
  ProgramFrame: () => <div data-testid="program-frame" />,
  Thumb: (p: { graphic: { template: string } | null; guide?: boolean }) => (
    <div data-testid="thumb" data-guide={String(p.guide)}>
      {p.graphic?.template ?? 'nothing'}
    </div>
  ),
}));

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const data = { season, snapshot, timezone: 'America/Chicago' } as unknown as LoadedData;
const env: RundownEnv = {
  season,
  snapshot,
  timezone: 'America/Chicago',
  assetUrl: (p) => `../data/${p}`,
  showLogo: '../logo.svg',
  sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
};

const mount = document.createElement('div');
document.body.append(mount);
afterEach(() => act(() => render(null, mount)));

const $ = <T extends Element>(sel: string) => mount.querySelector<T>(sel)!;
const $$ = (sel: string) => [...mount.querySelectorAll(sel)];
const click = (el: Element) =>
  act(() => {
    (el as HTMLElement).click();
  });
const type = (el: HTMLInputElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }),
    );
  });

const rundown: RundownItem[] = [
  newItem('one', 'final-score', 'mbb', KINDS['final-score']!.defaults(env, 'mbb')),
  newItem('two', 'lower-third-name', null, {}, { name: 'Sam Rivera', title: 'Play-by-play' }),
  newItem('three', 'lower-third-name', null),
];

async function live(
  options: {
    items?: RundownItem[];
    focus?: boolean;
    side?: 'open' | 'closed' | 'unset';
    barSlot?: HTMLElement;
  } = {},
) {
  // The right-hand column is open here unless a test is about the rail.
  if (options.side === 'unset') localStorage.removeItem('xp-live-side');
  else localStorage.setItem('xp-live-side', options.side ?? 'open');
  const hub = createMemoryHub();
  const link = createControlLink({ transport: hub.connect() });
  createOutputLink({
    transport: hub.connect(),
    handlers: { take() {}, update() {}, clear() {}, panic() {} },
  });
  const store: Store = await openStore({
    backend: memoryBackend(),
    machine: { id: 'pc', name: 'PC' },
  });
  const source = options.items ?? rundown;
  let n = 0;
  let items: LiveItem[] = [];
  const compute = () => (items = source.map((i) => resolveLive(i, env, store.get().quickFixes)));
  compute();
  const director = createDirector({
    link,
    items: () => items,
    bug: () => liveBug(items, env),
  });
  store.subscribe(() => {
    compute();
    draw();
  });
  const draw = () =>
    act(() =>
      render(
        <LiveScreen
          link={link}
          director={director}
          items={items}
          rundownItems={source}
          data={data}
          store={store}
          transportKind="broadcast"
          sharedParams={new URLSearchParams()}
          previewSrc="/output/?static=1"
          newId={() => `q${++n}`}
          hasFocus={() => options.focus ?? true}
          transport={null}
          barSlot={options.barSlot ?? null}
          here={{ week: '2027-W06', seasonDataVersion: 'v1' }}
          ownRundown="Week 6"
        />,
        mount,
      ),
    );
  director.subscribe(() => void draw());
  await draw();
  return { link, store, director };
}

describe('the Live screen', () => {
  it('starts with Quick fix folded into a rail, opens it, and remembers the choice', async () => {
    await live({ side: 'unset' });
    expect(mount.querySelector('[data-testid="quickfix"]')).toBeNull();
    expect(mount.querySelector('.live-grid')!.className).toContain('side-closed');
    const open = $<HTMLButtonElement>('.live-rail .rail-toggle');
    expect(open.getAttribute('aria-expanded')).toBe('false');
    await click(open);
    expect($('[data-testid="quickfix"]')).toBeTruthy();
    expect(localStorage.getItem('xp-live-side')).toBe('open');
    await click($('.live-side .rail-toggle'));
    expect(mount.querySelector('[data-testid="quickfix"]')).toBeNull();
    expect(localStorage.getItem('xp-live-side')).toBe('closed');
  });

  it('the rail says when the previewed item has a local fix, so it is not forgotten', async () => {
    const { store } = await live({ side: 'closed' });
    expect(mount.querySelector('.live-rail .tag.local')).toBeNull();
    await act(() => {
      store.update((d) => {
        d.quickFixes.push({
          id: 'f1',
          itemId: 'one',
          field: 'text.headline',
          value: 'Hello',
          at: 'now',
        });
      });
    });
    expect($('.live-rail .tag.local').textContent).toBe('Local');
  });

  it('puts the layer buttons below the Take row, and Preview beside Program', async () => {
    await live();
    const order = ['.live-panes', '.take-row', '.layers'].map((sel) => $(sel));
    for (let i = 1; i < order.length; i++)
      expect(
        order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    expect($$('.live-panes .live-pane')).toHaveLength(2);
  });

  it('lists the rundown with the preview marked next, and the status bar', async () => {
    await live();
    const rows = [...mount.querySelectorAll('.live-item')];
    expect(rows).toHaveLength(3);
    expect(rows[0]!.textContent).toContain('NEXT');
    expect(rows[2]!.textContent).toContain('Blocked');
    expect($('[data-testid="preview-label"]').textContent).toContain('· 1');
    expect($('[data-testid="clock"]').textContent).not.toBe('');
    expect($('[data-testid="link-status"]').textContent).toContain('This browser');
    expect($('[data-testid="output-seen"]').textContent).toContain('No output seen yet');
    expect($('[data-testid="keys-state"]').textContent).toBe('Keys on');
  });

  it('puts the version menu and the status chips in the top bar, and the clock by Take', async () => {
    const bar = document.createElement('div');
    document.body.append(bar);
    await live({ barSlot: bar });
    await act(async () => {});
    for (const id of ['version-button', 'link-status', 'output-seen', 'keys-state'])
      expect(bar.querySelector(`[data-testid="${id}"]`), id).toBeTruthy();
    // The version menu comes before the chips, as in the mockup.
    expect(
      bar
        .querySelector('[data-testid="version-button"]')!
        .compareDocumentPosition(bar.querySelector('[data-testid="link-status"]')!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(bar.querySelector('[data-testid="clock"]')).toBeNull();
    expect($('.take-row [data-testid="clock"]')).toBeTruthy();
    await act(() => render(null, mount));
    bar.remove();
  });

  it('says plainly when this window has no focus, because keys will not arrive', async () => {
    await live({ focus: false });
    expect($('[data-testid="keys-state"]').textContent).toContain('Keys off');
    expect($('.live').className).toContain('unfocused');
  });

  it('Enter takes the preview item, marks it on air and moves the preview on', async () => {
    const { link } = await live();
    await press('Enter');
    expect(link.state().layers.full?.id).toBe('final-score:one');
    expect($('[data-testid="live-item-1"]').textContent).toContain('ON AIR');
    expect($('[data-testid="live-item-2"]').textContent).toContain('NEXT');
    expect($('[data-testid="layer-full"]').textContent).toContain('Final score');
    expect($('[data-testid="message"]').textContent).toMatch(/^Taken:/);
  });

  it('clicking an item moves the preview and takes nothing', async () => {
    const { link } = await live();
    await click($('[data-testid="live-item-2"]'));
    expect($('[data-testid="preview-label"]').textContent).toContain('· 2');
    expect(link.state().layers).toEqual({ bug: null, lower: null, full: null });
  });

  it('shows the digits as they are typed, and jumps on Enter', async () => {
    await live();
    await press('2');
    expect($('[data-testid="digits"]').textContent).toContain('2');
    await press('Enter');
    expect($('[data-testid="preview-label"]').textContent).toContain('· 2');
  });

  it('G turns the guide on for the preview only', async () => {
    await live();
    const preview = () => $('.frame-preview [data-testid="thumb"]');
    expect(preview().getAttribute('data-guide')).toBe('false');
    await press('g');
    expect(preview().getAttribute('data-guide')).toBe('true');
  });

  it('a blocked item says why, and Enter refuses it', async () => {
    const { link, director } = await live();
    director.select(2);
    await act(() => {});
    expect($('[data-testid="preview-reasons"]').textContent).toContain('Type the text first.');
    await press('Enter');
    expect($('[data-testid="message"]').textContent).toContain('Not taken');
    expect(link.state().layers.lower).toBeNull();
  });

  it('Shift+Esc cuts everything, and the Live screen has no second Clear button', async () => {
    const { link } = await live();
    await press('Enter');
    await press('Enter');
    expect(link.state().layers.lower).not.toBeNull();
    await press('Escape', { shiftKey: true });
    expect(link.state().layers).toEqual({ bug: null, lower: null, full: null });
    // The one Clear button lives in the shell's top bar. Two within reach is one too many.
    expect(mount.querySelector('[data-testid="panic"]')).toBeNull();
    expect(
      [...mount.querySelectorAll('button')].some((b) => /panic/i.test(b.textContent ?? '')),
    ).toBe(false);
  });

  it('a quick fix is saved, badged Local, applies to the next take, and U puts it on air', async () => {
    const { link, store, director } = await live();
    director.select(1);
    await act(() => {});
    const name = mount.querySelector<HTMLInputElement>(
      '[data-testid="quickfix"] input[type="text"]',
    )!;
    expect(name.value).toBe('Sam Rivera');
    await type(name, 'Samuel Rivera');
    expect(store.get().quickFixes).toHaveLength(1);
    expect($('[data-testid="live-item-2"]').textContent).toContain('Local');
    await press('Enter');
    expect((link.state().layers.lower?.data as { name: string }).name).toBe('Samuel Rivera');
    // A second fix while it is on air is not sent until U.
    director.select(1);
    await act(() => {});
    const field = mount.querySelector<HTMLInputElement>(
      '[data-testid="quickfix"] input[type="text"]',
    )!;
    await type(field, 'Sam R. Rivera');
    expect((link.state().layers.lower?.data as { name: string }).name).toBe('Samuel Rivera');
    await press('u');
    expect((link.state().layers.lower?.data as { name: string }).name).toBe('Sam R. Rivera');
  });

  it('typing in the quick fix box never takes or clears anything', async () => {
    const { link, director } = await live();
    director.select(1);
    await act(() => {});
    const field = mount.querySelector<HTMLInputElement>(
      '[data-testid="quickfix"] input[type="text"]',
    )!;
    await act(() => {
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', bubbles: true }));
    });
    expect(link.state().layers.lower).toBeNull();
    expect(link.state().layers.full).toBeNull();
  });

  it('says what was fixed in the message line, and that Update on air shows it', async () => {
    const { director } = await live();
    director.select(1);
    await act(() => {});
    await type(
      mount.querySelector<HTMLInputElement>('[data-testid="quickfix"] input[type="text"]')!,
      'Other',
    );
    expect($('[data-testid="message"]').textContent).toContain('(this PC only)');
    expect($('[data-testid="quickfix"]').textContent).toContain('fixed on this PC');
  });

  it('Reset this fix returns the item to what the rundown says', async () => {
    const { store, director } = await live();
    director.select(1);
    await act(() => {});
    await type(
      mount.querySelector<HTMLInputElement>('[data-testid="quickfix"] input[type="text"]')!,
      'Other',
    );
    await click(
      [...mount.querySelectorAll('button')].find((b) => b.textContent === 'Reset this fix')!,
    );
    expect(store.get().quickFixes).toEqual([]);
    expect($('[data-testid="live-item-2"]').textContent).not.toContain('Local');
  });

  it('fixes one data field chosen from a list', async () => {
    const { store, director } = await live();
    const select = mount.querySelector<HTMLSelectElement>('[data-testid="quickfix"] select')!;
    expect([...select.options].some((o) => o.textContent?.startsWith('home › name'))).toBe(true);
    await act(() => {
      select.value = 'home.name';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(store.get().quickFixes[0]?.field).toBe('data.home.name');
    expect(director.getState().index).toBe(0);
  });

  it('an empty rundown says how to build one, and panic still works', async () => {
    const { link } = await live({ items: [] });
    expect($('[data-testid="live-empty"]').textContent).toContain('Rundown screen');
    link.take('full', { id: 'x', template: 'final-score', data: {} });
    await press('Escape', { shiftKey: true });
    expect(link.state().layers.full).toBeNull();
  });
});
