import { useEffect, useMemo, useState } from 'preact/hooks';
import type { LoadedData } from '../data.ts';
import { assetsOf, cacheStatus, type CacheStatus } from '../rundown/assets.ts';
import type { Editor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { pickerOptions } from '../rundown/picker.ts';
import { resolveItem, summarize, type ResolvedItem } from '../rundown/resolve.ts';
import { seedRundown, type ShowTemplate } from '../rundown/show-template.ts';
import type { Store } from '../state/index.ts';
import { useStoreDoc } from './hooks.ts';
import { ItemEditor } from './item-editor.tsx';
import { PublishPanel, type PublishPanelProps } from './publish.tsx';
import { Thumb } from './thumb.tsx';

// The Rundown screen: the list of what goes to air, in order. Each item shows a picture drawn from
// live data and a status, so a problem is found here, with time to fix it, not on air.

export interface RundownProps {
  data: LoadedData;
  store: Store;
  editor: Editor;
  env: RundownEnv;
  showTemplate: ShowTemplate;
  /** The static output page, for thumbnails. */
  thumbSrc: string;
  newId: () => string;
  /** Whether a URL is in this browser's offline cache. Null when the browser has no cache. */
  isCached: ((url: string) => Promise<boolean>) | null;
  /** Publish: where episodes go and what they are stamped with. */
  publish: Omit<PublishPanelProps, 'store' | 'blocked'>;
}

const STATUS_TEXT = { ready: 'Ready', warning: 'Warning', blocked: 'Blocked' } as const;
const LAYER_TEXT = { bug: 'Bug', lower: 'Lower third', full: 'Full screen' } as const;

export function RundownScreen(props: RundownProps) {
  const { editor, env, store } = props;
  const doc = useStoreDoc(store);
  const [selected, setSelected] = useState<string | null>(null);
  const [adding, setAdding] = useState('');
  const [left, setLeft] = useState<{ template: string; sport: string | null; reason: string }[]>(
    [],
  );
  const [dragging, setDragging] = useState<string | null>(null);

  const items = editor.items();
  const resolved = useMemo(
    () => new Map<string, ResolvedItem>(items.map((i) => [i.id, resolveItem(i, env)])),
    // The editor reads the store, so a new document means new items.
    [doc, env],
  );
  const counts = summarize([...resolved.values()]);
  const active = doc.rundowns.find((r) => r.id === doc.activeRundownId) ?? null;
  const options = useMemo(() => pickerOptions(env, adding), [env, adding]);
  const week = props.data.snapshot.meta.week;

  const [cache, setCache] = useState<Record<string, CacheStatus>>({});
  useEffect(() => {
    const check = props.isCached;
    if (!check) return;
    let stale = false;
    void (async () => {
      const next: Record<string, CacheStatus> = {};
      for (const item of items) {
        const graphic = resolved.get(item.id)?.graphic;
        if (graphic)
          next[item.id] = await cacheStatus(assetsOf(graphic.data), check, location.href);
      }
      if (!stale) setCache(next);
    })();
    return () => {
      stale = true;
    };
  }, [resolved, props.isCached]);

  const fromTemplate = () => {
    const seeded = seedRundown(props.showTemplate, env, props.newId);
    editor.create(`${props.showTemplate.name}, week ${week}`, seeded.items);
    setLeft(seeded.left);
    setSelected(null);
  };

  const selectedItem = items.find((i) => i.id === selected) ?? null;

  return (
    <section class="rundown" data-testid="rundown">
      <div class="rundown-bar">
        <label>
          Rundown{' '}
          <select
            value={doc.activeRundownId ?? ''}
            aria-label="Rundown"
            onChange={(e) => {
              editor.setActive((e.target as HTMLSelectElement).value);
              setSelected(null);
            }}
          >
            {doc.rundowns.length === 0 && <option value="">(none yet)</option>}
            {doc.rundowns.map((r) => (
              <option value={r.id} key={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        {active && (
          <input
            type="text"
            aria-label="Rundown name"
            value={active.name}
            onInput={(e) => editor.rename(active.id, (e.target as HTMLInputElement).value)}
          />
        )}
        <button type="button" onClick={fromTemplate}>
          New from the show template
        </button>
        <button
          type="button"
          onClick={() => {
            editor.create(`Blank, week ${week}`);
            setLeft([]);
            setSelected(null);
          }}
        >
          New blank rundown
        </button>
        <button type="button" disabled={editor.undoLabel() === null} onClick={() => editor.undo()}>
          Undo{editor.undoLabel() ? ` ${editor.undoLabel()}` : ''}
        </button>
      </div>

      {left.length > 0 && (
        <p class="banner warn" data-testid="left-out">
          Left out of the new rundown:{' '}
          {left
            .map((l) => `${l.template}${l.sport ? ` (${l.sport})` : ''}: ${l.reason}`)
            .join(' · ')}
        </p>
      )}
      {editor.unreadable() > 0 && (
        <p class="banner error" role="alert">
          {editor.unreadable()} item{editor.unreadable() === 1 ? '' : 's'} in this rundown could not
          be read and {editor.unreadable() === 1 ? 'is' : 'are'} not shown. They are kept in the
          file.
        </p>
      )}

      {active && (
        <p class="summary" data-testid="summary">
          {items.length} item{items.length === 1 ? '' : 's'}:{' '}
          <span class="ready">{counts.ready} ready</span>,{' '}
          <span class="warning">{counts.warning} with warnings</span>,{' '}
          <span class="blocked">{counts.blocked} blocked</span>
        </p>
      )}
      {active && <PublishPanel {...props.publish} store={store} blocked={counts.blocked} />}
      {!active && (
        <p class="muted">Start with the show template, or a blank rundown, then add items.</p>
      )}

      <ol class="items" data-testid="items">
        {items.map((item, index) => {
          const r = resolved.get(item.id)!;
          const c = cache[item.id];
          return (
            <li
              key={item.id}
              class={`item ${r.status}${selected === item.id ? ' selected' : ''}`}
              data-testid={`item-${index + 1}`}
              draggable
              onDragStart={() => setDragging(item.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragging && dragging !== item.id) editor.move(dragging, index);
                setDragging(null);
              }}
              onClick={() => setSelected(item.id)}
            >
              <span class="num">{index + 1}</span>
              <Thumb src={props.thumbSrc} graphic={r.graphic} layer={r.layer} />
              <div class="what">
                <div class="title">{r.title}</div>
                <div class="muted">
                  {r.layer ? LAYER_TEXT[r.layer] : '?'} · {item.template}
                </div>
                <div class={`status ${r.status}`}>
                  {STATUS_TEXT[r.status]}
                  {r.reasons.length > 0 && `: ${r.reasons.map((x) => x.text).join('; ')}`}
                </div>
                {c && c.total > 0 && (
                  <div class={c.missing.length === 0 ? 'cache ok' : 'cache warn'}>
                    {c.missing.length === 0
                      ? 'Images saved for offline'
                      : `${c.missing.length} of ${c.total} images not saved for offline yet`}
                  </div>
                )}
              </div>
              <div class="buttons" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-label={`Move item ${index + 1} up`}
                  disabled={index === 0}
                  onClick={() => editor.move(item.id, index - 1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`Move item ${index + 1} down`}
                  disabled={index === items.length - 1}
                  onClick={() => editor.move(item.id, index + 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const copy = editor.duplicate(item.id);
                    if (copy) setSelected(copy);
                  }}
                >
                  Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    editor.remove(item.id);
                    if (selected === item.id) setSelected(null);
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          );
        })}
      </ol>

      {active && (
        <div class="adder">
          <h3>Add an item</h3>
          <input
            type="search"
            class="search"
            placeholder="Try: standings football, player card smith, final score liberty"
            aria-label="Add an item"
            value={adding}
            onInput={(e) => setAdding((e.target as HTMLInputElement).value)}
          />
          <ul class="hits" data-testid="picker">
            {options.length === 0 && <li class="muted">Nothing matches.</li>}
            {options.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  class="link"
                  onClick={() => {
                    const item = o.make(props.newId);
                    editor.add(item, selected);
                    setSelected(item.id);
                  }}
                >
                  {o.label}
                </button>{' '}
                <span class="muted">{o.detail}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {selectedItem && (
        <ItemEditor
          key={selectedItem.id}
          item={selectedItem}
          resolved={resolved.get(selectedItem.id)!}
          env={env}
          editor={editor}
        />
      )}
    </section>
  );
}
