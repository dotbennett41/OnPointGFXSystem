// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createControlLink, createMemoryHub } from '@extra-point/messaging';
import { createDirector } from '../live/index.ts';
import { memoryTransport, publishEpisode, type EpisodeTransport } from '../publish/index.ts';
import { createEditor } from '../rundown/editor.ts';
import { newItem } from '../rundown/item.ts';
import { memoryBackend, openStore, type Store } from '../state/index.ts';
import { LoadPanel, type LoadPanelProps } from './load-panel.tsx';

const stamp = { week: '2026-W49', seasonDataVersion: 'v3' };
const at = new Date('2026-12-07T15:00:00Z');
const mount = document.createElement('div');
document.body.append(mount);
afterEach(() => act(() => render(null, mount)));

const $ = <T extends Element>(sel: string) => mount.querySelector<T>(sel)!;
const text = () => mount.textContent ?? '';
const button = (label: string | RegExp) =>
  [...mount.querySelectorAll('button')].find((b) =>
    typeof label === 'string' ? b.textContent?.trim() === label : label.test(b.textContent ?? ''),
  )!;
const click = (el: Element) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });
const wait = (ms = 0) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

async function build(transport: EpisodeTransport, name = 'Sam', own = 'Build room') {
  const store = await openStore({
    backend: memoryBackend(),
    machine: { id: own, name: own },
    now: () => at,
  });
  const editor = createEditor(store, { newId: () => 'x', now: () => at });
  editor.create('Week 49', [newItem('a', 'lower-third-name', null, {}, { name })]);
  await publishEpisode({ store, transport, stamp, now: () => at });
  return { store, editor };
}

async function panel(
  transport: EpisodeTransport | null,
  extra: Partial<LoadPanelProps> = {},
): Promise<{ store: Store; select: ReturnType<typeof vi.fn> }> {
  const store = await openStore({
    backend: memoryBackend(),
    machine: { id: 'control', name: 'Control room' },
    now: () => at,
  });
  const link = createControlLink({ transport: createMemoryHub().connect() });
  const director = createDirector({ link, items: () => [], bug: () => null });
  const select = vi.spyOn(director, 'select');
  const draw = () =>
    act(() =>
      render(
        <LoadPanel
          store={store}
          transport={transport}
          here={stamp}
          director={director}
          previewItemId={() => null}
          ownRundown={null}
          pollMs={25}
          {...extra}
        />,
        mount,
      ),
    );
  store.subscribe(() => void draw());
  await draw();
  await wait();
  return { store, select };
}

describe('the Load panel', () => {
  it('with no shared folder or bridge, says where versions come from', async () => {
    await panel(null);
    expect($('[data-testid="load-none"]').textContent).toContain('shared folder or the bridge');
    expect($('[data-testid="load-running"]').textContent).toContain('nothing');
  });

  it('offers a published version to load, loads it, and says what is running', async () => {
    const transport = memoryTransport();
    await build(transport);
    const { store } = await panel(transport);
    expect($('[data-testid="new-version"]').textContent).toContain('Version 1');
    expect($('[data-testid="versions"]').textContent).toContain('Build room');
    await click(button('Load version 1'));
    expect(store.get().loaded?.number).toBe(1);
    expect($('[data-testid="load-running"]').textContent).toContain('version 1, Week 49');
    expect($('[data-testid="load-note"]').textContent).toContain('Nothing on air was touched.');
    // Nothing newer: no notice.
    expect(mount.querySelector('[data-testid="new-version"]')).toBeNull();
  });

  it('notices a republish while running, changes nothing until it is accepted, and says what is dropped', async () => {
    const transport = memoryTransport();
    const room = await build(transport);
    const { store } = await panel(transport);
    await click(button('Load version 1'));
    store.update((d) => {
      d.quickFixes.push({ id: 'q', itemId: 'a', field: 'text.name', value: 'Local', at: '' });
    });
    room.editor.update('a', { text: { name: 'Samuel' } });
    await publishEpisode({ store: room.store, transport, stamp, now: () => at });
    await wait(60); // the panel looks again on its own
    const notice = $('[data-testid="new-version"]');
    expect(notice.textContent).toContain('A new version was published');
    expect(notice.textContent).toContain('Nothing has changed here yet.');
    expect(notice.textContent).toContain('What is on air is not touched.');
    expect(notice.textContent).toContain('Quick fixes on this PC (1) are dropped');
    // Still version 1, with its quick fix.
    expect(store.get().loaded?.number).toBe(1);
    expect(store.get().quickFixes).toHaveLength(1);

    await click(button('Accept version 2'));
    expect(store.get().loaded?.number).toBe(2);
    expect(store.get().quickFixes).toEqual([]);
    expect($('[data-testid="load-note"]').textContent).toContain('1 quick fix on this PC dropped.');
    expect(mount.querySelector('[data-testid="new-version"]')).toBeNull();
  });

  it('on a stamp mismatch warns, stops, and loads only after Load anyway', async () => {
    const transport = memoryTransport();
    await build(transport);
    const { store } = await panel(transport, {
      here: { week: '2026-W50', seasonDataVersion: 'v3' },
    });
    await click(button('Load version 1'));
    expect($('[data-testid="mismatch"]').textContent).toContain('built for week 2026-W49');
    expect(store.get().loaded).toBeNull();
    await click(button('Cancel'));
    expect(mount.querySelector('[data-testid="mismatch"]')).toBeNull();
    expect(store.get().loaded).toBeNull();
    await click(button('Load version 1'));
    await click(button('Load anyway'));
    expect(store.get().loaded?.number).toBe(1);
    expect(mount.querySelector('[data-testid="mismatch"]')).toBeNull();
  });

  it('keeps the preview on the same item after a new version, by finding it again', async () => {
    const transport = memoryTransport();
    const room = await build(transport);
    room.editor.add(newItem('b', 'lower-third-name', null, {}, { name: 'Pat' }));
    await publishEpisode({ store: room.store, transport, stamp, now: () => at });
    const { select } = await panel(transport, { previewItemId: () => 'b' });
    await click(button('Load version 2'));
    expect(select).toHaveBeenLastCalledWith(1);
  });

  it("lets any version be loaded, and goes back to this PC's own rundown", async () => {
    const transport = memoryTransport();
    const room = await build(transport);
    room.editor.update('a', { text: { name: 'Samuel' } });
    await publishEpisode({ store: room.store, transport, stamp, now: () => at });
    const { store } = await panel(transport, { ownRundown: 'Mine' });
    await click(button('Load version 2'));
    const select = $<HTMLSelectElement>('[data-testid="versions"]');
    await act(() => {
      select.value = '1';
      select.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await click(button('Load'));
    expect(store.get().loaded?.number).toBe(1);
    await click(button("Use this PC's rundown instead"));
    expect(store.get().loaded).toBeNull();
    expect($('[data-testid="load-running"]').textContent).toContain("this PC's own rundown, Mine");
  });

  it('says plainly when the folder or bridge cannot be reached, and when a load fails', async () => {
    const transport = memoryTransport();
    await build(transport);
    transport.list = async () => {
      throw new Error('Cannot reach the bridge at pc:8787. Is it running?');
    };
    const { store } = await panel(transport);
    expect($('[data-testid="load-error"]').textContent).toContain('Cannot reach the bridge');
    expect(text()).toContain('(none published)');

    const broken = memoryTransport();
    await build(broken);
    broken.read = async () => {
      throw new Error('The episode file is not valid JSON.');
    };
    await act(() => render(null, mount));
    const second = await panel(broken);
    await click(button('Load version 1'));
    expect($('[data-testid="load-note"]').textContent).toBe(
      'Not loaded: The episode file is not valid JSON.',
    );
    expect(second.store.get().loaded).toBeNull();
    expect(store.get().loaded).toBeNull();
  });

  it('lists a damaged file as skipped instead of failing', async () => {
    const transport = memoryTransport();
    await build(transport);
    transport.files.set(2, '{ broken');
    await panel(transport);
    expect($('[data-testid="load-problems"]').textContent).toContain('episode-002.json');
    expect($('[data-testid="versions"]').textContent).toContain('Version 1');
  });
});
