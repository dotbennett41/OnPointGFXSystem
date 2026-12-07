// @vitest-environment happy-dom
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryTransport } from '../publish/index.ts';
import { createEditor } from '../rundown/editor.ts';
import { newItem } from '../rundown/item.ts';
import { memoryBackend, openStore } from '../state/index.ts';
import { PublishPanel, type PublishPanelProps } from './publish.tsx';

const stamp = { week: '2026-W49', seasonDataVersion: 'v3' };
const at = new Date('2026-12-07T15:00:00Z');
const mount = document.createElement('div');
document.body.append(mount);
afterEach(() => act(() => render(null, mount)));

const $ = <T extends Element>(sel: string) => mount.querySelector<T>(sel)!;
const click = (el: Element) =>
  act(async () => {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 0));
  });

async function panel(extra: Partial<PublishPanelProps> = {}, withRundown = true) {
  const store = await openStore({
    backend: memoryBackend(),
    machine: { id: 'build', name: 'Build room' },
    now: () => at,
  });
  const editor = createEditor(store, { newId: () => 'x', now: () => at });
  if (withRundown)
    editor.create('Week 49', [newItem('a', 'lower-third-name', null, {}, { name: 'Sam' })]);
  const transport = memoryTransport('Shared folder Program');
  const draw = () =>
    act(() =>
      render(
        <PublishPanel
          store={store}
          transport={transport}
          whyNot="Choose a folder."
          stamp={stamp}
          blocked={0}
          now={() => at}
          {...extra}
        />,
        mount,
      ),
    );
  store.subscribe(() => void draw());
  await draw();
  return { store, editor, transport };
}

describe('the Publish panel', () => {
  it('starts with nothing published and says where it will go', async () => {
    await panel();
    expect($('[data-testid="publish-status"]').textContent).toBe(
      'Nothing published from this PC yet.',
    );
    expect($('[data-testid="publish-where"]').textContent).toBe('To: Shared folder Program');
  });

  it('publishes, reports the version, and then says nothing has changed', async () => {
    const { transport } = await panel();
    await click($('.publish button'));
    expect($('[data-testid="publish-result"]').textContent).toBe(
      'Published version 1 (1 item) to Shared folder Program.',
    );
    expect([...transport.files.keys()]).toEqual([1]);
    expect($('[data-testid="publish-status"]').textContent).toContain('Last published: version 1');
    expect($('[data-testid="publish-status"]').textContent).toContain('Nothing has changed since.');
  });

  it('says "Changed since" once the rundown is edited, and a second publish is version 2', async () => {
    const { editor, transport } = await panel();
    await click($('.publish button'));
    await act(() => {
      editor.update('a', { text: { name: 'Samuel' } });
    });
    expect($('[data-testid="publish-status"]').textContent).toContain('Changed since.');
    await click($('.publish button'));
    expect([...transport.files.keys()]).toEqual([1, 2]);
    expect($('[data-testid="publish-status"]').textContent).toContain('Nothing has changed since.');
  });

  it('with nowhere to put an episode, the button is off and the reason is shown', async () => {
    await panel({ transport: null });
    expect($<HTMLButtonElement>('.publish button').disabled).toBe(true);
    expect($('[data-testid="publish-where"]').textContent).toBe('Choose a folder.');
  });

  it('with an empty rundown the button is off', async () => {
    const { editor } = await panel();
    await act(() => {
      editor.remove('a');
    });
    expect($<HTMLButtonElement>('.publish button').disabled).toBe(true);
  });

  it('asks before publishing blocked items, and publishes nothing on no', async () => {
    const confirm = vi.fn(() => false);
    const { transport } = await panel({ blocked: 2, confirm });
    await click($('.publish button'));
    expect(confirm).toHaveBeenCalledWith(
      '2 items are blocked and cannot go to air. Publish anyway?',
    );
    expect(transport.files.size).toBe(0);
    confirm.mockReturnValue(true);
    await click($('.publish button'));
    expect(transport.files.size).toBe(1);
  });

  it('shows a failure in plain words and keeps nothing', async () => {
    const { store, transport } = await panel();
    transport.write = async () => {
      throw new Error('The folder is full.');
    };
    await click($('.publish button'));
    expect($('[data-testid="publish-result"]').textContent).toBe(
      'Not published: The folder is full.',
    );
    expect(store.get().published).toEqual([]);
  });
});
