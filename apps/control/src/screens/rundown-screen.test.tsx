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
import { newItem, type RundownItem } from '../rundown/item.ts';
import { KIND_LIST, KINDS } from '../rundown/kinds.ts';
import { ShowTemplate } from '../rundown/show-template.ts';
import { memoryBackend, openStore } from '../state/index.ts';
import { RundownScreen } from './rundown.tsx';

// The thumbnails are iframes that happy-dom cannot load. Their drawing is tested in the browser.
// The large one reports a rectangle for every piece its template declares, as the output page does.
vi.mock('./thumb.tsx', async () => {
  const { useEffect } = await import('preact/hooks');
  const { slotsOf } = await import('@extra-point/templates/src/slots.ts');
  return {
    Thumb: (p: {
      graphic: { template: string; data: unknown } | null;
      onSlots?: (slots: unknown[]) => void;
    }) => {
      const template = p.graphic?.template ?? '';
      useEffect(() => {
        p.onSlots?.(
          slotsOf(template).map((slot, i) => ({
            id: slot.id,
            x: i * 0.12,
            y: 0.1,
            w: 0.1,
            h: 0.1,
          })),
        );
      }, [template]);
      return (
        <div data-testid="thumb" data-data={JSON.stringify(p.graphic?.data ?? null)}>
          {p.graphic?.template ?? 'nothing'}
        </div>
      );
    },
  };
});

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
  [...within.querySelectorAll('button')].find(
    (b) => b.textContent?.trim() === label || b.getAttribute('aria-label') === label,
  )!;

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
    expect($('[data-testid="summary"]').textContent).toMatch(/\d+ items? · \d+ ready/);
    // The text-only items at the ends are blocked until someone types, and say so.
    expect(mount.textContent).toContain('Type the text first.');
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
    editor.setBlankAfterNew(false);
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'standings');
    await click(button("Standings · Men's basketball"));
    await type($('input[aria-label="Add an item"]'), 'corner');
    await click(button('Corner bug'));
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'corner-bug']);
    // The big picture shows what was added; there is no form under it.
    expect($('[data-testid="stage"]')).toBeTruthy();
    expect(mount.querySelector('.item-editor')).toBeNull();
  });

  it('moves, duplicates and deletes, and undo brings a deleted item back', async () => {
    const { editor } = await screen();
    editor.setBlankAfterNew(false);
    await click(button('New blank rundown'));
    for (const q of ['standings', 'corner', 'lower third: name']) {
      await type($('input[aria-label="Add an item"]'), q);
      await click($$('[data-testid="picker"] button')[0]!);
    }
    const first = editor.items().map((i) => i.template);
    expect(first).toHaveLength(3);
    // The grip on each row moves it: arrow keys for a keyboard, a drag for a mouse or a finger.
    await act(() => {
      $('[data-testid="grip-3"]').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
      );
    });
    expect(editor.items().map((i) => i.template)).toEqual([first[0], first[2], first[1]]);
    expect(mount.querySelector('button[aria-label^="Move item 3 up"]')).toBeNull();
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
    // The first item cannot move up and the last cannot move down: the key does nothing.
    const before = editor.items().map((i) => i.id);
    await act(() => {
      $('[data-testid="grip-1"]').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }),
      );
      $('[data-testid="grip-4"]').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    });
    expect(editor.items().map((i) => i.id)).toEqual(before);
  });

  it('typing a name unblocks a lower third, and one undo undoes all the typing', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'lower third: name');
    await click($$('[data-testid="picker"] button')[0]!);
    expect($('.item').className).toContain('blocked');
    // With no picture to click, the pieces are parts of the shell on the picture.
    await click($('[data-testid="fix-name"]'));
    await type($<HTMLInputElement>('[data-testid="menu-text-name"]'), 'Sa');
    await type($<HTMLInputElement>('[data-testid="menu-text-name"]'), 'Sam Rivera');
    expect($('.item .title').textContent).toBe('Lower third: Sam Rivera');
    expect($('.item').className).toContain('ready');
    // A ready item says nothing: only a warning or a block gets words.
    expect(mount.querySelector('.item .status')).toBeNull();
    expect($('[data-testid="stage-status"]').textContent).toContain('Ready');
    await click(button('Undo change'));
    expect(editor.items()[0]!.text['name'] ?? '').toBe('');
    expect($('.item').className).toContain('blocked');
  });

  it('every full-screen graphic with a headline has an H on the picture that opens it', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    const h = $('[data-testid="headline-button"]');
    expect(h.className).not.toContain('set');
    await click(h);
    // The box is ready to type in: no second click.
    expect(document.activeElement).toBe($('[data-testid="menu-text-headline"]'));
    await type($('[data-testid="menu-text-headline"]'), 'Week 6');
    expect(editor.items()[0]!.text['headline']).toBe('Week 6');
    // Typed: the H stays (to change it), and says so.
    expect($('[data-testid="headline-button"]').className).toContain('set');
    // The old row of buttons below the picture is not offered for a headline.
    expect(mount.querySelector('[data-testid="fix-headline"]')).toBeNull();
  });

  it('a graphic with no headline has no H (the player card title is the player)', async () => {
    await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'player card');
    await click($$('[data-testid="picker"] button')[0]!);
    expect(mount.querySelector('[data-testid="headline-button"]')).toBeNull();
  });

  it('an item with no picture yet shows a shell of its pieces on the picture, not buttons below it', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'full-screen text');
    await click($$('[data-testid="picker"] button')[0]!);
    expect($('.item').className).toContain('blocked');
    // The shell sits inside the picture, and each part opens the same menu as a click on the real one.
    const shell = $('[data-testid="fix-pieces"]');
    expect(shell.closest('[data-testid="stage"]')).not.toBeNull();
    expect(shell.className).toContain('shell');
    expect(shell.textContent).toContain('Click to type the text');
    await click($('[data-testid="fix-text"]'));
    await type($('[data-testid="menu-text-text"]'), 'We are WKU');
    expect(editor.items()[0]!.text['text']).toBe('We are WKU');
    // Once the picture can be drawn the shell is gone and the real pieces are clickable.
    expect($('.item').className).toContain('ready');
    expect(mount.querySelector('.shell')).toBeNull();
  });

  it('head to head starts as two grey panes, one for each player', async () => {
    await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'head to head');
    await click($$('[data-testid="picker"] button')[0]!);
    const shell = $('[data-testid="fix-pieces"]');
    expect(shell.getAttribute('data-template')).toBe('head-to-head');
    // The first player is already there (the shell says who); the other side still asks.
    expect(shell.textContent).toContain('Marcus Hale');
    expect(shell.textContent).toContain('Choose the right player');
    expect(mount.querySelector('[data-testid="fix-left-player"]')).not.toBeNull();
    expect(mount.querySelector('[data-testid="fix-right-player"]')).not.toBeNull();
  });

  it('a headline over the limit is a warning that says how long it is', async () => {
    await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    await click($('[data-testid="slot-headline"]'));
    await type($('[data-testid="menu-text-headline"]'), 'x'.repeat(50));
    expect($('.item .status').textContent).toMatch(/Warning: .*50 characters/);
    expect($('[data-testid="piece-menu"] .count').className).toContain('over');
  });

  it('changing a player card to a game shows the games that player has', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'player card hale');
    await click($$('[data-testid="picker"] button')[0]!);
    await click($('[data-testid="slot-player"]'));
    // Season | Last game | Pick a game, and the games that player has are in the last list.
    const games = $<HTMLSelectElement>('[data-testid="menu-source"]');
    expect([...games.options].map((o) => o.textContent)[0]).toBe('Pick a game');
    await click(button('Last game', $('[data-testid="piece-menu"]')));
    expect(editor.items()[0]!.params['which']).toBe('last');
  });

  it('turning an optional piece off is saved on the item', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await type($('input[aria-label="Add an item"]'), 'final score');
    await click($$('[data-testid="picker"] button')[0]!);
    await click(button('Hide the line score', $('[data-testid="hide-menu"]')));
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

describe('pointing at the graphic', () => {
  const itemOf = (template: string, text: Record<string, string> = {}): RundownItem => {
    const kind = KINDS[template]!;
    const sport = kind.needsSport ? ('mbb' as const) : null;
    const params = kind.defaults(env, sport);
    // The fixture has no team leaders, so "the leader" cannot be found: name the players.
    if (template === 'player-card') params['player'] = { id: 'wku-mbb-0012' };
    if (template === 'head-to-head') {
      params['left'] = { player: { id: 'wku-mbb-0012' }, which: 'season' };
      // Only Marcus Hale has stats in the fixture, so a Head to head that draws is him twice.
      params['right'] = { player: { id: 'wku-mbb-0012' }, which: 'season' };
    }
    return newItem(`${template}-1`, template, sport, params, text);
  };
  async function withItem(item: RundownItem) {
    const made = await screen();
    await act(() => {
      made.editor.create('Test', [item]);
    });
    return made;
  }
  const slotButton = (id: string) => $<HTMLButtonElement>(`[data-testid="slot-${id}"]`);
  const stageData = () =>
    $('[data-testid="stage"] [data-testid="thumb"]').getAttribute('data-data')!;
  const hover = (el: Element, type: 'mouseenter' | 'mouseleave') =>
    act(() => {
      el.dispatchEvent(new MouseEvent(type, { bubbles: false }));
    });

  it('draws a real button over each piece the template declares, named for what it is', async () => {
    await withItem(itemOf('head-to-head'));
    expect($$('.slot-hit').map((b) => b.getAttribute('data-testid'))).toEqual([
      'slot-left-player',
      'slot-right-player',
      'slot-stats',
    ]);
    expect(slotButton('left-player').tagName).toBe('BUTTON');
    expect(slotButton('left-player').getAttribute('aria-label')).toBe('Change left player');
    // A real button is in the Tab order, so Enter and Space open it with no mouse.
    expect(slotButton('left-player').tabIndex).not.toBe(-1);
  });

  it('a click and a right-click open the same menu, and Escape closes it', async () => {
    await withItem(itemOf('lower-third-name', { name: 'Pat Lee' }));
    expect(mount.querySelector('[data-testid="piece-menu"]')).toBeNull();
    await click(slotButton('name'));
    expect($('[data-testid="piece-menu"]').getAttribute('aria-label')).toBe('Change name');
    await act(() => {
      $('[data-testid="piece-menu"]').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
    });
    expect(mount.querySelector('[data-testid="piece-menu"]')).toBeNull();
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    await act(() => {
      slotButton('title').dispatchEvent(menu);
    });
    expect(menu.defaultPrevented).toBe(true);
    expect($('[data-testid="piece-menu"]').getAttribute('aria-label')).toBe('Change title');
    await click(slotButton('name'));
    expect($('[data-testid="piece-menu"]').getAttribute('aria-label')).toBe('Change name');
  });

  it('typing in a text piece changes the item, and one undo goes back to before the typing', async () => {
    const { editor } = await withItem(itemOf('lower-third-name', { name: 'Pat Lee' }));
    await click(slotButton('name'));
    await type($<HTMLInputElement>('[data-testid="menu-text-name"]'), 'Pat Lee Jr');
    await type($<HTMLInputElement>('[data-testid="menu-text-name"]'), 'Patrick Lee');
    expect(editor.items()[0]!.text['name']).toBe('Patrick Lee');
    editor.undo();
    expect(editor.items()[0]!.text['name']).toBe('Pat Lee');
  });

  it('swaps the right player of a Head to head in three clicks', async () => {
    const { editor } = await withItem(itemOf('head-to-head'));
    await click(slotButton('right-player')); // 1: the piece
    await click($('[data-testid="menu-swap"]')); // 2: swap
    expect($('[data-testid="swap-panel"]').getAttribute('aria-label')).toBe(
      'Swap the right player',
    );
    await click($('[data-testid="swap-wku-mbb-0024"]')); // 3: the player
    const right = editor.items()[0]!.params['right'] as { player: unknown };
    expect(right.player).toEqual({ id: 'wku-mbb-0024' });
    // The left side is untouched, and the panel is closed.
    expect((editor.items()[0]!.params['left'] as { player: unknown }).player).toEqual({
      id: 'wku-mbb-0012',
    });
    expect(mount.querySelector('[data-testid="swap-panel"]')).toBeNull();
  });

  it('lists a roster by jersey number and position, and goes to another team', async () => {
    await withItem(itemOf('player-card'));
    await click(slotButton('player'));
    await click($('[data-testid="menu-swap"]'));
    expect($('[data-testid="swap-team"]').textContent).toBe('Western Kentucky');
    expect($$('[data-testid="roster"] .jersey').map((e) => e.textContent)).toEqual([
      '#00',
      '#12',
      '#24',
    ]);
    expect($('[data-testid="swap-wku-mbb-0012"]').textContent).toContain('G');
    expect($('[data-testid="swap-wku-mbb-0012"]').textContent).toContain('Showing');
    await act(() => {
      const another = $<HTMLSelectElement>('[data-testid="swap-another-team"]');
      another.value = 'liberty';
      another.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect($('[data-testid="swap-team"]').textContent).toBe('Liberty');
    expect($$('[data-testid="roster"] .name').map((e) => e.textContent)).toEqual(['Sam Teller']);
  });

  it('finds a player on any team by search', async () => {
    await withItem(itemOf('player-card'));
    await click(slotButton('player'));
    await click($('[data-testid="menu-swap"]'));
    await type($('[data-testid="swap-search"]'), 'teller');
    expect($$('[data-testid="roster"] .name').map((e) => e.textContent?.trim())).toEqual([
      'Sam Teller',
    ]);
    // Search crosses teams, so each result says whose player it is.
    expect($('[data-testid="roster"] .who').textContent).toContain('Liberty');
  });

  it('flags a player who has a gap or would not draw, before they are picked', async () => {
    await withItem(itemOf('player-card'));
    await click(slotButton('player'));
    await click($('[data-testid="menu-swap"]'));
    const flagged = $('[data-testid="swap-wku-mbb-0000"]');
    expect(flagged.className).toMatch(/warning|blocked/);
    expect(flagged.querySelector('.flag.warning, .flag.blocked')!.textContent).toBeTruthy();
    expect($('[data-testid="swap-wku-mbb-0012"]').className).toContain('ready');
  });

  it('pointing at a name shows it on the picture without saving, and leaving puts it back', async () => {
    const { editor } = await withItem(itemOf('player-card'));
    const before = JSON.stringify(editor.items()[0]);
    expect(stageData()).toContain('Marcus Hale');
    await click(slotButton('player'));
    await click($('[data-testid="menu-swap"]'));
    await hover($('[data-testid="swap-wku-mbb-0024"]'), 'mouseenter');
    expect(stageData()).toContain('Dee Okafor-Smith');
    expect(JSON.stringify(editor.items()[0])).toBe(before);
    await hover($('[data-testid="swap-wku-mbb-0024"]'), 'mouseleave');
    expect(stageData()).toContain('Marcus Hale');
    // Nothing needs a hover: a click on the name commits it.
    await click($('[data-testid="swap-wku-mbb-0024"]'));
    expect(stageData()).toContain('Dee Okafor-Smith');
  });

  it('five WKU player cards without picking the team twice', async () => {
    const { editor } = await withItem(itemOf('player-card'));
    const next = async () => {
      await click(slotButton('player'));
      await click($('[data-testid="menu-copy"]'));
    };
    await next();
    await next();
    const names = editor.items().map((i) => (i.params['player'] as { id?: string }).id ?? 'top');
    // Marcus Hale (the leader, found each week), then the roster in jersey order, wrapping.
    expect(editor.items()).toHaveLength(3);
    expect(names.slice(1)).toHaveLength(2);
    expect(new Set(names).size).toBe(3);
    // The copy is the selected item, so pressing again carries on down the roster.
    expect($('[data-testid="item-3"]').className).toContain('selected');
    await next();
    await next();
    expect(editor.items()).toHaveLength(5);
    // One undo takes back one copy.
    await click(button('Undo duplicate'));
    expect(editor.items()).toHaveLength(4);
  });

  it('puts the right player of a Head to head on the left player’s team in one click', async () => {
    const { editor } = await withItem(itemOf('head-to-head'));
    // The right side moves to the left player's team.
    await click(slotButton('right-player'));
    await click($('[data-testid="menu-same-team"]'));
    const right = editor.items()[0]!.params['right'] as { player: { id: string } };
    expect(right.player.id).toMatch(/^wku-mbb-/);
    expect(button('Undo change')).toBeTruthy();
  });

  it('swaps from the path bar too, so there is a button for every person', async () => {
    const { editor } = await withItem(itemOf('head-to-head'));
    await click($('[data-testid="crumb-person-left"]'));
    expect($('[data-testid="swap-panel"]').getAttribute('aria-label')).toBe('Swap the left player');
    await click($('[data-testid="swap-wku-mbb-0024"]'));
    expect((editor.items()[0]!.params['left'] as { player: unknown }).player).toEqual({
      id: 'wku-mbb-0024',
    });
  });

  it('hides a piece from the path bar, and brings it back', async () => {
    const { editor } = await withItem(itemOf('final-score'));
    await click(slotButton('line'));
    await click($('[data-testid="menu-hide-line"]'));
    expect(editor.items()[0]!.hidden).toEqual(['lineScore']);
    expect($('[data-testid="hide-menu"]').textContent).toContain('Show the line score');
  });

  it('the Graphic crumb makes the item another kind of graphic, and Undo goes back', async () => {
    const { editor } = await withItem(itemOf('standings'));
    await act(() => {
      const select = $<HTMLSelectElement>('[data-testid="crumb-graphic"]');
      select.value = 'corner-bug';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(editor.items()[0]!.template).toBe('corner-bug');
    expect($('[data-testid="pathbar"]').textContent).toContain('About');
    await click(button('Undo change graphic'));
    expect(editor.items()[0]!.template).toBe('standings');
  });

  it('the Stats from crumb changes where the numbers come from', async () => {
    const { editor } = await withItem(itemOf('player-card'));
    await act(() => {
      const select = $<HTMLSelectElement>('[data-testid="crumb-stats-from"]');
      select.value = 'last';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(editor.items()[0]!.params['which']).toBe('last');
  });

  it('Ctrl D copies to the next item, but not while typing in a box', async () => {
    const { editor } = await withItem(itemOf('player-card'));
    const press = (target: EventTarget = window) =>
      act(() => {
        target.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'd',
            ctrlKey: true,
            cancelable: true,
            bubbles: true,
          }),
        );
      });
    await press();
    expect(editor.items()).toHaveLength(2);
    // The copy is the next teammate, not the same player twice.
    expect(editor.items()[1]!.params['player']).not.toEqual(editor.items()[0]!.params['player']);
    const box = $('input[aria-label="Add an item"]');
    await press(box);
    expect(editor.items()).toHaveLength(2);
  });

  it('shows what is on the picture as chips under it', async () => {
    await withItem(itemOf('player-card'));
    expect($('[data-testid="stage-status"]').textContent).toContain('Ready');
    expect($('.stage-foot').textContent).toMatch(/\d+ stats/);
    expect($('.stage-foot .hint').textContent).toContain('Click any part');
  });

  it('+ Add a graphic is a gallery of kinds, one card each with its name, and a click adds one', async () => {
    const { editor } = await screen();
    await act(() => {
      editor.create('Test', []);
    });
    await click($('[data-testid="add-graphic"]'));
    const cards = $$('[data-testid="add-pop"] .gallery-card');
    // One card for each kind, and the Blank.
    expect(cards.length).toBe(KIND_LIST.length + 1);
    for (const card of cards) {
      // A picture, or "No preview yet" for a kind this week's data cannot draw (the fixture has no leaders).
      expect(card.querySelector('[data-testid="thumb"], .gallery-blank')).toBeTruthy();
      expect(card.querySelector('.gallery-name')!.textContent!.length).toBeGreaterThan(0);
    }
    expect($$('[data-testid="add-pop"] [data-testid="thumb"]').length).toBeGreaterThan(5);
    await click($('[data-testid="add-standings"]'));
    // A Blank comes with it, so Enter takes the graphic and Enter again clears it.
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'blank']);
    expect(editor.items()[0]!.sport).toBe('mbb');
    // The gallery closes, and the new item is the one being edited.
    expect(mount.querySelector('[data-testid="add-pop"]')).toBeNull();
    expect($('[data-testid="crumb-graphic"]')).toBeTruthy();
  });

  it('closes the menu when another item is chosen', async () => {
    await screen();
    await click(button('New from the show template'));
    await click(
      slotButton(
        ($('[data-testid="slot-layer"]').firstElementChild as HTMLElement).dataset['testid']!.slice(
          5,
        ),
      ),
    );
    expect($('[data-testid="piece-menu"]')).toBeTruthy();
    await click($('[data-testid="item-2"]'));
    expect(mount.querySelector('[data-testid="piece-menu"]')).toBeNull();
  });
});

describe('Blank and Motion', () => {
  const pickByTest = (id: string) => click($(`[data-testid="${id}"]`));
  const setSelect = (el: HTMLSelectElement, value: string) =>
    act(() => {
      el.value = value;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    });

  it('adding a graphic adds a Blank after it, and a corner bug gets none', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-standings');
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'blank']);
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-corner-bug');
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'blank', 'corner-bug']);
  });

  it('keeps each graphic with its Blank: the next one lands after the Blank', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-standings');
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-final-score');
    expect(editor.items().map((i) => i.template)).toEqual([
      'standings',
      'blank',
      'final-score',
      'blank',
    ]);
  });

  it('the Blank card adds one by itself, and the checkbox turns the automatic ones off', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await click($('[data-testid="add-graphic"]'));
    await click($('[data-testid="blank-after-new"]'));
    expect(editor.blankAfterNew()).toBe(false);
    await pickByTest('add-standings');
    expect(editor.items().map((i) => i.template)).toEqual(['standings']);
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-blank');
    expect(editor.items().map((i) => i.template)).toEqual(['standings', 'blank']);
  });

  it('a Blank in the list says what it does, and its path bar has no Motion chip', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    editor.setBlankAfterNew(false);
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-blank');
    expect($('[data-testid="items"]').textContent).toContain('Clears the screen');
    expect($('[data-testid="crumb-blank"]').textContent).toContain('clears the screen');
    expect(mount.querySelector('[data-testid="motion-chip"]')).toBeNull();
    expect(mount.querySelector('[data-testid="crumb-graphic"]')).toBeNull();
    expect(editor.items()).toHaveLength(1);
  });

  it('the Motion chip is the last one in the path bar and starts on Auto', async () => {
    await screen();
    await click(button('New blank rundown'));
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-standings');
    expect($('[data-testid="motion-chip"] summary').classList.contains('crumb')).toBe(true);
    const chips = $$('[data-testid="pathbar"] summary.crumb, [data-testid="pathbar"] label.crumb');
    expect(chips.at(-1)).toBe($('[data-testid="motion-chip"] summary'));
    expect($('[data-testid="motion-value"]').textContent).toBe('Auto');
  });

  it('choosing how it comes in and goes out is saved on the item, and Auto takes it back', async () => {
    const { editor } = await screen();
    await click(button('New blank rundown'));
    await click($('[data-testid="add-graphic"]'));
    await pickByTest('add-standings');
    await setSelect($('[data-testid="motion-enter"]'), 'in-drop');
    expect(editor.items()[0]!.motion).toEqual({ enter: 'in-drop' });
    expect($('[data-testid="motion-value"]').textContent).toBe('In: Drop, pane by pane');
    await setSelect($('[data-testid="motion-exit"]'), 'out-fade');
    expect(editor.items()[0]!.motion).toEqual({ enter: 'in-drop', exit: 'out-fade' });
    expect($('[data-testid="motion-value"]').textContent).toBe('Custom');
    await setSelect($('[data-testid="motion-enter"]'), '');
    await setSelect($('[data-testid="motion-exit"]'), '');
    expect(editor.items()[0]!.motion).toBeUndefined();
    expect($('[data-testid="motion-value"]').textContent).toBe('Auto');
  });
});
