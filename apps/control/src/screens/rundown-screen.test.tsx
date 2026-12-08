// @vitest-environment happy-dom
import { act } from 'preact/test-utils';
import { render } from 'preact';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import showTemplateJson from '../../../../config/show-template.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { LoadedData } from '../data.ts';
import { createEditor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { KINDS } from '../rundown/kinds.ts';
import { ShowTemplate } from '../rundown/show-template.ts';
import { memoryBackend, openStore } from '../state/index.ts';
import { RundownScreen } from './rundown.tsx';

// The thumbnails are iframes that happy-dom cannot load. Their drawing is tested in the browser.
vi.mock('./thumb.tsx', () => ({
  Thumb: (p: { graphic: { template: string } | null }) => (
    <div data-testid="thumb">{p.graphic?.template ?? 'nothing'}</div>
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

const STAMP = { week: '2027-W06', seasonDataVersion: 'v1' };

const mount = document.createElement('div');
document.body.append(mount);
afterEach(() => act(() => render(null, mount)));

const $ = <T extends Element>(sel: string) => mount.querySelector<T>(sel)!;
const $$ = (sel: string) => [...mount.querySelectorAll(sel)];
const click = (el: Element) =>
  act(() => {
    (el as HTMLElement).click();
  });
const type = (el: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(() => {
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const button = (label: string, within: ParentNode = mount) =>
  [...within.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;

async function screen(isCached: ((url: string) => Promise<boolean>) | null = null) {
  const store = await openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });
  let n = 0;
  const newId = () => `id${++n}`;
  const editor = createEditor(store, { newId });
  await act(() =>
    render(
      <RundownScreen
        data={data}
        store={store}
        editor={editor}
        env={env}
        showTemplate={ShowTemplate.parse(showTemplateJson)}
        thumbSrc="/output/?static=1"
        newId={newId}
        isCached={isCached}
        publish={{ transport: null, whyNot: 'No folder.', stamp: STAMP }}
      />,
      mount,
    ),
  );
  return { store, editor };
}

describe('the Rundown screen', () => {
  it('starts empty and says how to begin', async () => {
    await screen();
    expect(mount.textContent).toContain('Start with the show template');
    expect(mount.querySelector('[data-testid="picker"]')).toBeNull();
  });

  it('builds a rundown from the show template, with a thumbnail and a status for each item', async () => {
    const { editor } = await screen();
    await click(button('New from the show template'));
    const items = editor.items();
    expect(items.length).toBeGreaterThan(3);
    expect($$('.item')).toHaveLength(items.length);
    // One small picture per row, and the large one for the selected item.
    expect($$('[data-testid="thumb"]')).toHaveLength(items.length + 1);
    expect($('[data-testid="stage"] [data-testid="thumb"]')).toBeTruthy();
    expect($('[data-testid="summary"]').textContent).toMatch(
      /\d+ items?: \d+ ready, \d+ with warnings, \d+ blocked/,
    );
    // The text-only items at the ends are blocked until someone types, and say so.
    expect(mount.textContent).toContain('Blocked: Type the text first.');
  });

  it('what could not be built this week is listed, with the reason', async () => {
    const { store } = await screen();
    expect(store.get().rundowns).toHaveLength(0);
    await click(button('New from the show template'));
    // The fixture has no team leaders, so the leaders item cannot be built and is left out.
    expect($('[data-testid="left-out"]').textContent).toContain(
      'stat-leaders (mbb): The snapshot has no team leaders for "ppg"',
    );
  });

  it('adds an item from the picker, after the selected one', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'standings');
    await click(button("Standings · Men's basketball"));
    await type($('input[aria-label="Add an item"]'), 'corner');
    await click(button('Corner bug'));
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'corner-bug']);
    expect($('[data-testid="item-editor"]')).toBeTruthy();
  });

  it('moves, duplicates and deletes, and undo brings a deleted item back', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    for (const q of ['standings', 'corner', 'lower third: name']) {
      await type($('input[aria-label="Add an item"]'), q);
      await click($$('[data-testid="picker"] button')[0]!);
    }
    const first = editor.items().map((i) => i.template);
    expect(first).toHaveLength(3);
    await click($('button[aria-label="Move item 3 up"]'));
    expect(editor.items().map((i) => i.template)).toEqual([first[0], first[2], first[1]]);
    // The buttons above the large picture act on the selected item, and the copy becomes selected.
    await click(button('Duplicate'));
    expect(editor.items()).toHaveLength(4);
    await click(button('Delete'));
    expect(editor.items()).toHaveLength(3);
    expect(button('Undo delete')).toBeTruthy();
    await click(button('Undo delete'));
    expect(editor.items()).toHaveLength(4);
    expect(button('Redo delete')).toBeTruthy();
    await click(button('Redo delete'));
    expect(editor.items()).toHaveLength(3);
    await click(button('Undo delete'));
    // The first item cannot move up and the last cannot move down.
    await click($('[data-testid="item-1"]'));
    expect($<HTMLButtonElement>('button[aria-label="Move item 1 up"]').disabled).toBe(true);
    await click($('[data-testid="item-4"]'));
    expect($<HTMLButtonElement>('button[aria-label="Move item 4 down"]').disabled).toBe(true);
  });

  it('typing a name unblocks a lower third, and one undo undoes all the typing', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'lower third: name');
    await click($$('[data-testid="picker"] button')[0]!);
    expect($('.item').className).toContain('blocked');
    const nameBox = $$('.item-editor input[type="text"]')[0] as HTMLInputElement;
    await type(nameBox, 'Sa');
    await type($$('.item-editor input[type="text"]')[0] as HTMLInputElement, 'Sam Rivera');
    expect($('.item .title').textContent).toBe('Lower third: Sam Rivera');
    expect($('.item').className).toContain('ready');
    // A ready item says nothing: only a warning or a block gets words.
    expect(mount.querySelector('.item .status')).toBeNull();
    expect($('.stage-status').textContent).toContain('Ready');
    await click(button('Undo change'));
    expect(editor.items()[0]!.text['name'] ?? '').toBe('');
    expect($('.item').className).toContain('blocked');
  });

  it('a headline over the limit is a warning that says how long it is', async () => {
    await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    const box = $('.item-editor textarea') as HTMLTextAreaElement;
    await type(box, 'x'.repeat(50));
    expect($('.item .status').textContent).toMatch(/Warning: .*50 characters/);
    expect($('.item-editor .count').className).toContain('over');
  });

  it('changing a player card to a game shows the games that player has', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'player card hale');
    await click($$('[data-testid="picker"] button')[0]!);
    const sources = $$('.item-editor select').find((s) =>
      [...s.querySelectorAll('option')].some((o) => o.textContent === 'Most recent game'),
    ) as HTMLSelectElement;
    expect([...sources.options].map((o) => o.textContent).slice(0, 2)).toEqual([
      'The season',
      'Most recent game',
    ]);
    await act(() => {
      sources.value = 'last';
      sources.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(editor.items()[0]!.params['which']).toBe('last');
  });

  it('turning an optional piece off is saved on the item', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    const box = $$('.item-editor .check input').find((c) =>
      c.parentElement?.textContent?.includes('lineScore'),
    ) as HTMLInputElement | undefined;
    expect(box).toBeDefined();
    await act(() => {
      box!.checked = false;
      box!.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(editor.items()[0]!.hidden).toContain('lineScore');
  });

  it('says whether the images are saved for offline use', async () => {
    const have = vi.fn(async (url: string) => url.includes('wku'));
    await screen(have);
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect($('.item .cache').textContent).toMatch(/images not saved for offline yet/);
  });

  it('the sport chip narrows what the search offers, and Ctrl K goes to the search', async () => {
    await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'standings');
    expect($$('[data-testid="picker"] button').length).toBeGreaterThan(0);
    const sport = $<HTMLSelectElement>('select[aria-label="Sport for new items"]');
    expect([...sport.options].map((o) => o.textContent)).toEqual([
      'All sports',
      "Men's basketball",
    ]);
    await act(() => {
      sport.value = 'mbb';
      sport.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const labels = $$('[data-testid="picker"] button').map((b) => b.textContent);
    expect(labels.every((l) => !l!.includes('Volleyball'))).toBe(true);
    (document.activeElement as HTMLElement | null)?.blur();
    await act(() => {
      dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true }));
    });
    expect(document.activeElement).toBe($('input[aria-label="Add an item"]'));
  });

  it('shows the first item on the stage without a click, and follows a click', async () => {
    const { editor } = await screen();
    await click(button('New from the show template'));
    const first = editor.items()[0]!;
    expect($('.pathbar').textContent).toContain(KINDS[first.template]!.label);
    await click($('[data-testid="item-2"]'));
    expect($('[data-testid="item-2"]').className).toContain('selected');
    expect($('[data-testid="item-1"]').className).not.toContain('selected');
  });

  it('two rundowns can be told apart and switched between', async () => {
    const { store } = await screen();
    await click(button('New blank rundown'));
    await click(button('New blank rundown'));
    expect(store.get().rundowns).toHaveLength(2);
    const select = $<HTMLSelectElement>('select[aria-label="Rundown"]');
    expect(select.options).toHaveLength(2);
  });
});
