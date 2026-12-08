import type { Sport } from '@extra-point/schema';
import { createPortal } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LoadedData } from '../data.ts';
import { assetsOf, cacheStatus, type CacheStatus } from '../rundown/assets.ts';
import type { Editor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { KINDS } from '../rundown/kinds.ts';
import { pickerOptions } from '../rundown/picker.ts';
import { pieceMenu, type Patch } from '../rundown/pieces.ts';
import { slotsOf } from '@extra-point/templates/src/slots.ts';
import { resolveItem, summarize, type ResolvedItem } from '../rundown/resolve.ts';
import {
  nextOnTeam,
  playerSides,
  sameTeamAsLeft,
  withPlayer,
  type Side,
} from '../rundown/roster.ts';
import { seedRundown, type ShowTemplate } from '../rundown/show-template.ts';
import type { Store } from '../state/index.ts';
import { useStoreDoc } from './hooks.ts';
import { PublishPanel, type PublishPanelProps } from './publish.tsx';
import { PieceMenuView, SlotLayer, SwapPanel } from './stage-pieces.tsx';
import { Thumb, type SlotRect } from './thumb.tsx';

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
  /** Goes to Review, where a player's photo or number is fixed. Absent where there is no Review. */
  onReview?: () => void;
  /** The top bar's slot for the show menu, sport and search. Absent: they are drawn at the top of this screen. */
  barSlot?: HTMLElement | null;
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
  // Where a row being dragged by touch would land, and which grip to give focus back to after a key move.
  const [dropAt, setDropAt] = useState<number | null>(null);
  const regrip = useRef<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const showMenu = useRef<HTMLDetailsElement>(null);
  // Pointing at the picture: where the pieces are, which one has its menu open, and the swap panel.
  const [slots, setSlots] = useState<SlotRect[]>([]);
  const [menuSlot, setMenuSlot] = useState<string | null>(null);
  const [swap, setSwap] = useState<{ side: Side; slotId: string } | null>(null);
  const [previewPlayer, setPreviewPlayer] = useState<string | null>(null);

  const items = editor.items();
  const resolved = useMemo(
    () => new Map<string, ResolvedItem>(items.map((i) => [i.id, resolveItem(i, env)])),
    // The editor reads the store, so a new document means new items.
    [doc, env],
  );
  const counts = summarize([...resolved.values()]);
  const active = doc.rundowns.find((r) => r.id === doc.activeRundownId) ?? null;
  const [sport, setSport] = useState<Sport | ''>('');
  const options = useMemo(
    () => pickerOptions(env, adding, 30, sport === '' ? null : sport),
    [env, adding, sport],
  );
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

  // Something is always selected when there is something to select, so the stage is never empty.
  const selectedItem = items.find((i) => i.id === selected) ?? items[0] ?? null;
  const current = selectedItem ? resolved.get(selectedItem.id)! : null;
  const currentCache = selectedItem ? cache[selectedItem.id] : undefined;

  // Pointing at a name in the swap panel shows that person on the big picture without saving.
  const previewed = useMemo(
    () =>
      selectedItem && swap && previewPlayer
        ? resolveItem(withPlayer(selectedItem, swap.side, previewPlayer), env)
        : null,
    [selectedItem, swap, previewPlayer, env],
  );
  const shown = previewed?.graphic ? previewed : current;

  const closePieces = () => {
    setMenuSlot(null);
    setSwap(null);
    setPreviewPlayer(null);
  };
  // Another item means another picture: whatever was open for the last one is closed.
  useEffect(() => {
    closePieces();
  }, [selectedItem?.id]);
  const change = (patch: Patch, options?: { coalesce?: boolean }) => {
    if (selectedItem) editor.update(selectedItem.id, patch, options);
  };
  // Fast duplicates: five players of one team without picking the team five times.
  const nextPlayer =
    selectedItem && selectedItem.template === 'player-card'
      ? nextOnTeam(selectedItem, null, env)
      : null;
  const mateForRight =
    selectedItem && selectedItem.template === 'head-to-head'
      ? sameTeamAsLeft(selectedItem, env)
      : null;
  // Pieces you cannot point at: with no picture, every one; with a picture, the text still empty
  // (an empty headline takes no room on the picture, so there is nothing to click).
  const fixSlots = selectedItem
    ? slotsOf(selectedItem.template).filter((slot) =>
        shown?.graphic
          ? slot.kind === 'text' && slot.field && !(selectedItem.text[slot.field] ?? '').trim()
          : slot.kind !== 'player' && slot.kind !== 'piece',
      )
    : [];
  const hideChoices = selectedItem
    ? slotsOf(selectedItem.template)
        .filter((s) => s.hides)
        .map((s) => pieceMenu(selectedItem, s.id, env)?.entries.find((e) => e.type === 'action'))
    : [];

  // After a key move the list has re-ordered: give focus back to the grip that was moved.
  useEffect(() => {
    const id = regrip.current;
    regrip.current = null;
    if (id) document.querySelector<HTMLElement>(`[data-grip="${id}"]`)?.focus();
  }, [items.map((i) => i.id).join()]);

  // Ctrl K (or Cmd K) goes straight to "Add a graphic", from anywhere on this screen.
  const adder = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        adder.current?.focus();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const sportChoices = Object.entries(env.sports) as [Sport, { label: string }][];
  const barSlot = props.barSlot ?? null;

  const addOption = (o: (typeof options)[number]) => {
    const item = o.make(props.newId);
    // After the one you picked, or at the end when you have not picked one.
    editor.add(item, selected);
    setSelected(item.id);
    setAdding('');
    setAddOpen(false);
    // The list of matches is shown while the search has focus: let go of it so it gets out of the way.
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const hitsList = (testid: string) => (
    <ul class="hits" data-testid={testid}>
      {options.length === 0 && <li class="muted">Nothing matches.</li>}
      {options.map((o) => (
        <li key={o.id}>
          <button type="button" class="link" onClick={() => addOption(o)}>
            {o.label}
          </button>{' '}
          <span class="muted">{o.detail}</span>
        </li>
      ))}
    </ul>
  );
  const closeShowMenu = () => {
    if (showMenu.current) showMenu.current.open = false;
  };

  // What this screen puts in the top bar: which show, which sport, and the search.
  const bar = (
    <>
      <details class="menu show-menu" ref={showMenu} open={!active || undefined}>
        <summary data-testid="show-menu">{active ? active.name : 'Choose a show'}</summary>
        <div class="menu-body">
          <label class="field">
            Rundown
            <select
              value={doc.activeRundownId ?? ''}
              aria-label="Rundown"
              onChange={(e) => {
                editor.setActive((e.target as HTMLSelectElement).value);
                setSelected(null);
                closeShowMenu();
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
            <label class="field">
              Name
              <input
                type="text"
                aria-label="Rundown name"
                value={active.name}
                onInput={(e) => editor.rename(active.id, (e.target as HTMLInputElement).value)}
              />
            </label>
          )}
          <button
            type="button"
            onClick={() => {
              fromTemplate();
              closeShowMenu();
            }}
          >
            New from the show template
          </button>
          <button
            type="button"
            onClick={() => {
              editor.create(`Blank, week ${week}`);
              setLeft([]);
              setSelected(null);
              closeShowMenu();
            }}
          >
            New blank rundown
          </button>
        </div>
      </details>
      <select
        class="sport-pick"
        value={sport}
        aria-label="Sport for new items"
        title="Which sport the search offers"
        onChange={(e) => setSport((e.target as HTMLSelectElement).value as Sport | '')}
      >
        <option value="">All sports</option>
        {sportChoices.map(([key, info]) => (
          <option value={key} key={key}>
            {info.label}
          </option>
        ))}
      </select>
      <div class="bar-search">
        <input
          ref={adder}
          type="search"
          class="search"
          placeholder="Search graphics"
          title="Search graphics (Ctrl K)"
          aria-label="Add an item"
          aria-keyshortcuts="Control+K"
          disabled={!active}
          value={adding}
          onInput={(e) => setAdding((e.target as HTMLInputElement).value)}
        />
        {active && hitsList('picker')}
      </div>
    </>
  );

  return (
    <section class="rundown workspace" data-testid="rundown">
      {barSlot ? createPortal(bar, barSlot) : <div class="rundown-bar">{bar}</div>}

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

      {!active && (
        <p class="muted">Start with the show template, or a blank rundown, then add items.</p>
      )}

      <div class="rd-body">
        <aside class="rd-list" aria-label="Rundown items">
          <div class="list-head">
            <strong>Rundown</strong>
            {active && (
              <span class="summary" data-testid="summary">
                {items.length} item{items.length === 1 ? '' : 's'}:{' '}
                <span class="ready">{counts.ready} ready</span>,{' '}
                <span class="warning">{counts.warning} with warnings</span>,{' '}
                <span class="blocked">{counts.blocked} blocked</span>
              </span>
            )}
          </div>
          <ol class="items compact" data-testid="items">
            {items.map((item, index) => {
              const r = resolved.get(item.id)!;
              const c = cache[item.id];
              return (
                <li
                  key={item.id}
                  class={`item ${r.status}${selectedItem?.id === item.id ? ' selected' : ''}${dropAt === index ? ' drop-here' : ''}`}
                  data-testid={`item-${index + 1}`}
                  data-index={index}
                  draggable
                  onDragStart={() => setDragging(item.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragging && dragging !== item.id) editor.move(dragging, index);
                    setDragging(null);
                  }}
                  onClick={() => setSelected(item.id)}
                >
                  <button
                    type="button"
                    class="grip"
                    data-grip={item.id}
                    data-testid={`grip-${index + 1}`}
                    aria-label={`Move item ${index + 1}: drag, or use the up and down arrow keys`}
                    title="Drag to move"
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      const to =
                        e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : -1;
                      if (to < 0 || to >= items.length) return;
                      e.preventDefault();
                      regrip.current = item.id;
                      editor.move(item.id, to);
                    }}
                    onPointerDown={(e) => {
                      // A finger or pen drags from the grip; a mouse uses the browser's own drag.
                      if (e.pointerType === 'mouse') return;
                      const handle = e.currentTarget as HTMLElement;
                      handle.setPointerCapture(e.pointerId);
                      setSelected(item.id);
                      setDropAt(index);
                    }}
                    onPointerMove={(e) => {
                      if (dropAt === null || e.pointerType === 'mouse') return;
                      const row = document
                        .elementFromPoint(e.clientX, e.clientY)
                        ?.closest<HTMLElement>('[data-index]');
                      if (row) setDropAt(Number(row.dataset['index']));
                    }}
                    onPointerUp={(e) => {
                      if (dropAt === null || e.pointerType === 'mouse') return;
                      if (dropAt !== index) editor.move(item.id, dropAt);
                      setDropAt(null);
                    }}
                    onPointerCancel={() => setDropAt(null)}
                  >
                    <span class="bars" aria-hidden="true" />
                  </button>
                  <span class="num">{index + 1}</span>
                  <Thumb src={props.thumbSrc} graphic={r.graphic} layer={r.layer} width={112} />
                  <div class="what">
                    <div class="title">{r.title}</div>
                    <div class="muted kind">{KINDS[item.template]?.label ?? item.template}</div>
                    {r.status !== 'ready' && (
                      <div class={`status ${r.status}`}>
                        {STATUS_TEXT[r.status]}
                        {r.reasons.length > 0 && `: ${r.reasons.map((x) => x.text).join('; ')}`}
                      </div>
                    )}
                    {c && c.total > 0 && c.missing.length > 0 && (
                      <div class="cache warn">
                        {`${c.missing.length} of ${c.total} images not saved for offline yet`}
                      </div>
                    )}
                  </div>
                  <span class={`dot ${r.status}`} title={STATUS_TEXT[r.status]} />
                </li>
              );
            })}
          </ol>
          <div class="list-foot">
            <div class="adder">
              <button
                type="button"
                class="add-graphic"
                data-testid="add-graphic"
                aria-expanded={addOpen}
                disabled={!active}
                onClick={() => setAddOpen(!addOpen)}
              >
                <span aria-hidden="true">+</span> Add a graphic
              </button>
              {addOpen && active && (
                <div class="add-pop" data-testid="add-pop">
                  <input
                    type="search"
                    class="search"
                    placeholder="Search: standings football, player card smith"
                    aria-label="Search graphics to add"
                    autoFocus
                    value={adding}
                    onInput={(e) => setAdding((e.target as HTMLInputElement).value)}
                  />
                  {hitsList('add-picker')}
                </div>
              )}
            </div>
            <p class="muted hint">
              Enter takes the next one on the Live tab. Drag a row to move it.
            </p>
            {active && <PublishPanel {...props.publish} store={store} blocked={counts.blocked} />}
          </div>
        </aside>

        <div class="rd-stage">
          <div class="pathbar" data-testid="pathbar">
            {selectedItem && current ? (
              <>
                <span class="crumb">
                  <small>Graphic</small>
                  {KINDS[selectedItem.template]?.label ?? selectedItem.template}
                </span>
                {selectedItem.sport && (
                  <span class="crumb">
                    <small>Sport</small>
                    {KINDS[selectedItem.template]?.needsSport ? (
                      <select
                        aria-label="Sport of this graphic"
                        value={selectedItem.sport}
                        onChange={(e) => {
                          const next = (e.target as HTMLSelectElement).value as Sport;
                          // A new sport means a different game, player and stat list: start from its defaults.
                          const kind = KINDS[selectedItem.template]!;
                          change({ sport: next, params: kind.defaults(env, next) });
                        }}
                      >
                        {sportChoices.map(([key, info]) => (
                          <option value={key} key={key}>
                            {info.label}
                          </option>
                        ))}
                      </select>
                    ) : (
                      (env.sports[selectedItem.sport]?.label ?? selectedItem.sport)
                    )}
                  </span>
                )}
                <span class="crumb about">
                  <small>About</small>
                  {current.title}
                </span>
              </>
            ) : (
              <span class="muted">Add a graphic to start.</span>
            )}
            <span class="grow" />
            {selectedItem && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const copy = editor.duplicate(selectedItem.id);
                    if (copy) setSelected(copy);
                  }}
                >
                  Duplicate
                </button>
                {hideChoices.some(Boolean) && (
                  <details class="menu hide-menu" data-testid="hide-menu">
                    <summary>Hide a piece</summary>
                    <div class="menu-body">
                      {hideChoices.map((entry) =>
                        entry && entry.type === 'action' ? (
                          <button
                            type="button"
                            key={entry.id}
                            onClick={() => change(entry.apply())}
                          >
                            {entry.label}
                          </button>
                        ) : null,
                      )}
                    </div>
                  </details>
                )}
                <button
                  type="button"
                  onClick={() => {
                    editor.remove(selectedItem.id);
                    setSelected(null);
                  }}
                >
                  Delete
                </button>
              </>
            )}
            <button
              type="button"
              disabled={editor.undoLabel() === null}
              onClick={() => editor.undo()}
            >
              Undo{editor.undoLabel() ? ` ${editor.undoLabel()}` : ' change'}
            </button>
            <button
              type="button"
              disabled={editor.redoLabel() === null}
              onClick={() => editor.redo()}
            >
              Redo{editor.redoLabel() ? ` ${editor.redoLabel()}` : ''}
            </button>
          </div>

          {selectedItem && current && (
            <>
              <div class="stage-row">
                <div class="stage-main">
                  <div class="stage-frame" data-testid="stage">
                    <Thumb
                      src={props.thumbSrc}
                      graphic={shown?.graphic ?? null}
                      layer={shown?.layer ?? null}
                      width={1080}
                      onSlots={setSlots}
                    />
                    <SlotLayer
                      item={selectedItem}
                      slots={slots}
                      openId={menuSlot ?? swap?.slotId ?? null}
                      onOpen={(slotId) => {
                        setSwap(null);
                        setPreviewPlayer(null);
                        setMenuSlot(slotId);
                      }}
                    />
                  </div>
                  <p class="stage-status">
                    <span class={`status ${current.status}`}>
                      {STATUS_TEXT[current.status]}
                      {current.reasons.length > 0 &&
                        `: ${current.reasons.map((x) => x.text).join('; ')}`}
                    </span>
                    {currentCache &&
                      currentCache.total > 0 &&
                      currentCache.missing.length === 0 && (
                        <span class="cache ok">Images saved for offline</span>
                      )}
                    {current.layer && <span class="muted">{LAYER_TEXT[current.layer]}</span>}
                  </p>
                  <div class="quick-actions">
                    {/* The same panel as clicking a player on the picture, for when there is no picture
                    to click (the item is blocked) and for anyone who prefers a button. */}
                    {playerSides(selectedItem).map((side) => (
                      <button
                        type="button"
                        key={side ?? 'player'}
                        data-testid={`swap-${side ?? 'player'}`}
                        onClick={() => {
                          setMenuSlot(null);
                          setSwap({ side, slotId: side ? `${side}-player` : 'player' });
                        }}
                      >
                        {side ? `Swap ${side} player` : 'Swap player'}
                      </button>
                    ))}
                    {selectedItem.template === 'player-card' && (
                      <button
                        type="button"
                        data-testid="duplicate-next"
                        disabled={nextPlayer === null}
                        title="A copy of this card for the next player on the same team"
                        onClick={() => {
                          if (!nextPlayer) return;
                          const copy = editor.duplicate(selectedItem.id, {
                            params: withPlayer(selectedItem, null, nextPlayer).params,
                          });
                          if (copy) setSelected(copy);
                        }}
                      >
                        Duplicate, same team, next player
                      </button>
                    )}
                    {selectedItem.template === 'head-to-head' && (
                      <button
                        type="button"
                        data-testid="right-same-team"
                        disabled={mateForRight === null}
                        title="Put the right player on the left player’s team"
                        onClick={() => {
                          if (mateForRight)
                            change({
                              params: withPlayer(selectedItem, 'right', mateForRight).params,
                            });
                        }}
                      >
                        Make the right player the same team
                      </button>
                    )}
                  </div>
                  {fixSlots.length > 0 && (
                    <div class="fix-pieces" data-testid="fix-pieces">
                      <span class="muted">
                        {shown?.graphic
                          ? 'Nothing typed yet:'
                          : 'There is no picture yet. Fill in:'}
                      </span>
                      {fixSlots.map((slot) => (
                        <button
                          type="button"
                          key={slot.id}
                          data-testid={`fix-${slot.id}`}
                          onClick={() => {
                            setSwap(null);
                            setMenuSlot(slot.id);
                          }}
                        >
                          {shown?.graphic ? `Add ${slot.label.toLowerCase()}` : slot.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {menuSlot && !swap && (
                  <PieceMenuView
                    item={selectedItem}
                    slotId={menuSlot}
                    env={env}
                    onChange={change}
                    onSwap={(side) => setSwap({ side, slotId: menuSlot })}
                    onReview={props.onReview ?? null}
                    onClose={closePieces}
                  />
                )}
                {swap && (
                  <SwapPanel
                    item={selectedItem}
                    side={swap.side}
                    env={env}
                    onPick={(playerId) => {
                      change({ params: withPlayer(selectedItem, swap.side, playerId).params });
                      closePieces();
                    }}
                    onPreview={setPreviewPlayer}
                    onClose={closePieces}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
