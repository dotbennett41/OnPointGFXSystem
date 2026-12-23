import type { Sport } from '@extra-point/schema';
import { createPortal } from 'preact/compat';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { LoadedData } from '../data.ts';
import { assetsOf, cacheStatus, type CacheStatus } from '../rundown/assets.ts';
import type { Editor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { KINDS } from '../rundown/kinds.ts';
import type { ResolvedMotion } from '@extra-point/stage/src/motion.ts';
import { isBlank, newBlank, type RundownItem } from '../rundown/item.ts';
import { describeAuto, neighborsOf } from '../rundown/motion-choice.ts';
import { galleryEntries, pickerOptions } from '../rundown/picker.ts';
import { contextCrumbs, pieceMenu, type Patch } from '../rundown/pieces.ts';
import { slotsOf } from '@extra-point/templates/src/slots.ts';
import { resolveItem, summarize, type ResolvedItem } from '../rundown/resolve.ts';
import { nextOnTeam, withPlayer, type Side } from '../rundown/roster.ts';
import { seedRundown, type ShowTemplate } from '../rundown/show-template.ts';
import type { Store } from '../state/index.ts';
import { useStoreDoc } from './hooks.ts';
import {
  ChevronRight,
  CopyIcon,
  EyeOffIcon,
  PlusIcon,
  RedoIcon,
  SearchIcon,
  TrashIcon,
  UndoIcon,
} from './icons.tsx';
import { MotionChip } from './motion-chip.tsx';
import { PublishPanel, type PublishPanelProps } from './publish.tsx';
import { hasHeadline } from '../rundown/shell.ts';
import { PieceMenuView, ShellLayer, SlotLayer, SwapPanel } from './stage-pieces.tsx';
import { Thumb, type PlayCue, type SlotRect } from './thumb.tsx';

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
  /** The top bar's slot at the right (where Clear is on the other screens): Publish goes here. */
  barRight?: HTMLElement | null;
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
  // Which grip to give focus back to after a key move.
  const regrip = useRef<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const addWrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!addOpen) return;
    // Escape, or a click anywhere outside the button and the gallery, closes it.
    const close = (e: Event) => {
      const outside =
        e instanceof KeyboardEvent
          ? e.key === 'Escape'
          : !addWrap.current?.contains(e.target as Node);
      if (outside) setAddOpen(false);
    };
    addEventListener('keydown', close);
    addEventListener('mousedown', close);
    return () => {
      removeEventListener('keydown', close);
      removeEventListener('mousedown', close);
    };
  }, [addOpen]);
  const showMenu = useRef<HTMLDetailsElement>(null);
  // Pointing at the picture: where the pieces are, which one has its menu open, and the swap panel.
  const [slots, setSlots] = useState<SlotRect[]>([]);
  const [menuSlot, setMenuSlot] = useState<string | null>(null);
  // Counts openings, so choosing a piece whose menu is already open puts the cursor back in it.
  const [menuOpens, setMenuOpens] = useState(0);
  const [swap, setSwap] = useState<{ side: Side; slotId: string } | null>(null);
  const [previewPlayer, setPreviewPlayer] = useState<string | null>(null);
  // The theme's motion, told by the preview, and the Play button's run in it.
  const [themeMotion, setThemeMotion] = useState<ResolvedMotion | null | undefined>(undefined);
  const [cue, setCue] = useState<PlayCue | null>(null);
  const [playingId, setPlayingId] = useState<number | null>(null);

  const items = editor.items();
  const resolved = useMemo(
    () => new Map<string, ResolvedItem>(items.map((i) => [i.id, resolveItem(i, env)])),
    // The editor reads the store, so a new document means new items.
    [doc, env],
  );
  const counts = summarize([...resolved.values()]);
  const active = doc.rundowns.find((r) => r.id === doc.activeRundownId) ?? null;
  const [sport, setSport] = useState<Sport | ''>('');
  const gallery = useMemo(
    () =>
      galleryEntries(env, sport === '' ? null : sport).map((g) => ({
        ...g,
        resolved: resolveItem(g.preview, env),
      })),
    [env, sport],
  );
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
    const seeded = seedRundown(props.showTemplate, env, props.newId, {
      blanks: editor.blankAfterNew(),
    });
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

  const neighbors = selectedItem
    ? neighborsOf(items, resolved, selectedItem.id)
    : { before: null, after: null };
  const autoText =
    selectedItem && current?.layer
      ? describeAuto(themeMotion, current.layer, selectedItem, neighbors)
      : null;
  const playMotion = () => {
    closePieces();
    const id = (cue?.id ?? 0) + 1;
    setCue({
      id,
      before: neighbors.before?.graphic ?? null,
      after: neighbors.after?.graphic ?? null,
    });
    setPlayingId(id);
  };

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
  // "Copy to the next item": for a player card, the next player on the same team, so five players of
  // one team take five presses and no picking; for anything else, a plain copy.
  const nextPlayer =
    selectedItem && selectedItem.template === 'player-card'
      ? nextOnTeam(selectedItem, null, env)
      : null;
  const copyNext = () => {
    if (!selectedItem) return;
    const copy = editor.duplicate(
      selectedItem.id,
      nextPlayer ? { params: withPlayer(selectedItem, null, nextPlayer).params } : undefined,
    );
    if (copy) setSelected(copy);
  };
  // Pieces you cannot point at: with no picture, every one; with a picture, the text still empty
  // (an empty headline takes no room on the picture, so there is nothing to click).
  // The headline has its own H button on the picture, and a picture that cannot be drawn yet shows
  // its shell instead, so this is only the optional text that is still empty on a drawn picture.
  const fixSlots =
    selectedItem && shown?.graphic
      ? slotsOf(selectedItem.template).filter(
          (slot) =>
            slot.kind === 'text' &&
            slot.id !== 'headline' &&
            slot.field &&
            !(selectedItem.text[slot.field] ?? '').trim(),
        )
      : [];
  const hasH = selectedItem ? hasHeadline(selectedItem.template) : false;
  const headlineSet = selectedItem ? !!(selectedItem.text['headline'] ?? '').trim() : false;
  const openPiece = (slotId: string) => {
    setSwap(null);
    setPreviewPlayer(null);
    setMenuSlot(slotId);
    setMenuOpens((n) => n + 1);
  };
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
  const copyRef = useRef(copyNext);
  copyRef.current = copyNext;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        adder.current?.focus();
      }
      // Ctrl D copies to the next item, unless the cursor is in a box where typing is going on.
      const typing = (event.target as HTMLElement | null)?.closest?.('input, textarea, select');
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && !typing) {
        event.preventDefault();
        copyRef.current();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const sportChoices = Object.entries(env.sports) as [Sport, { label: string }][];
  const barSlot = props.barSlot ?? null;
  const barRight = props.barRight ?? null;

  const addOption = (o: (typeof options)[number]) => addItem(o.make(props.newId));
  const addItem = (item: RundownItem) => {
    // After the one you picked, or at the end when you have not picked one. A Blank comes with it
    // (in the same undo step) unless it is turned off, or the item is one that has no clearing to do.
    const autoBlank = editor.blankAfterNew();
    const withBlank = autoBlank && !isBlank(item) && item.template !== 'corner-bug';
    // With Blanks on, a graphic and its Blank stay together: adding after a graphic lands after its Blank.
    const at = items.findIndex((i) => i.id === selected);
    const next = at >= 0 ? items[at + 1] : undefined;
    const after = autoBlank && next && isBlank(next) ? next.id : selected;
    editor.add(item, after, withBlank ? { blankId: props.newId() } : {});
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
        <summary data-testid="show-menu">
          <span class="label">{active ? active.name : 'Choose a show'}</span>
          <span class="caret" aria-hidden="true" />
        </summary>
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
        class="pick sport-pick"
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
        <SearchIcon />
        <input
          ref={adder}
          type="search"
          class="search"
          placeholder="Find a team, player or game"
          title="Find a graphic to add (Ctrl K)"
          aria-label="Add an item"
          aria-keyshortcuts="Control+K"
          disabled={!active}
          value={adding}
          onInput={(e) => setAdding((e.target as HTMLInputElement).value)}
        />
        <kbd aria-hidden="true">Ctrl K</kbd>
        {active && hitsList('picker')}
      </div>
    </>
  );

  // The path bar: Graphic, then what the graphic is about, each a dropdown.
  const kind = selectedItem ? KINDS[selectedItem.template] : undefined;
  const crumbs = selectedItem && current ? contextCrumbs(selectedItem, env, current.title) : [];
  const defaultSport = (Object.keys(env.sports)[0] ?? null) as Sport | null;
  const switchKind = (template: string) => {
    if (!selectedItem) return;
    const to = KINDS[template];
    if (!to || template === selectedItem.template) return;
    const nextSport = to.needsSport ? (selectedItem.sport ?? defaultSport) : null;
    editor.retemplate(selectedItem.id, {
      template,
      sport: nextSport,
      params: to.defaults(env, nextSport),
    });
  };
  // Only worth a dropdown of its own when there is more than one sport, and the table is not one.
  const sportCrumb =
    selectedItem &&
    kind?.needsSport &&
    sportChoices.length > 1 &&
    !crumbs.some((c) => c.id === 'sport');
  const stageData = shown?.graphic?.data as { rows?: unknown[]; stats?: unknown[] } | undefined;
  const statsChip = stageData?.rows
    ? `${stageData.rows.length} stats both players have`
    : stageData?.stats
      ? `${stageData.stats.length} stats`
      : null;
  const hint = swap
    ? 'Swap a player and the photo and stats follow.'
    : 'Click any part of the graphic to change it.';

  return (
    <section class="rundown workspace" data-testid="rundown">
      {barSlot ? createPortal(bar, barSlot) : <div class="rundown-bar">{bar}</div>}
      {active &&
        (barRight ? (
          createPortal(
            <PublishPanel {...props.publish} store={store} blocked={counts.blocked} />,
            barRight,
          )
        ) : (
          <div class="rundown-bar">
            <PublishPanel {...props.publish} store={store} blocked={counts.blocked} />
          </div>
        ))}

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
                {items.length} item{items.length === 1 ? '' : 's'} ·{' '}
                <span class="ready">{counts.ready} ready</span>
                {counts.warning > 0 && (
                  <>
                    {' '}
                    · <span class="warning">{counts.warning} with warnings</span>
                  </>
                )}
                {counts.blocked > 0 && (
                  <>
                    {' '}
                    · <span class="blocked">{counts.blocked} blocked</span>
                  </>
                )}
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
                  class={`item ${r.status}${selectedItem?.id === item.id ? ' selected' : ''}`}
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
                  >
                    <span class="bars" aria-hidden="true" />
                  </button>
                  <span class="num">{index + 1}</span>
                  <Thumb src={props.thumbSrc} graphic={r.graphic} layer={r.layer} width={96} />
                  <div class="what">
                    <div class="title">{r.title}</div>
                    <div class={`muted kind${r.status === 'blocked' ? ' blocked' : ''}`}>
                      {r.status === 'blocked' && r.reasons[0]
                        ? r.reasons[0].text
                        : r.blank
                          ? 'Clears the screen'
                          : (KINDS[item.template]?.label ?? item.template)}
                    </div>
                    {r.status === 'warning' && (
                      <div class="status warning">
                        {STATUS_TEXT[r.status]}: {r.reasons.map((x) => x.text).join('; ')}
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
            <div class="adder" ref={addWrap}>
              <button
                type="button"
                class="add-graphic"
                data-testid="add-graphic"
                aria-expanded={addOpen}
                disabled={!active}
                onClick={() => setAddOpen(!addOpen)}
              >
                <PlusIcon /> Add a graphic
              </button>
              {addOpen && active && (
                <div
                  class="add-pop gallery"
                  data-testid="add-pop"
                  role="group"
                  aria-label="Kinds of graphic"
                >
                  {gallery.map((g) => {
                    const r = g.resolved;
                    return (
                      <button
                        type="button"
                        key={g.template}
                        class="gallery-card"
                        data-testid={`add-${g.template}`}
                        onClick={() => addItem(g.make(props.newId))}
                      >
                        {r.graphic ? (
                          <Thumb
                            src={props.thumbSrc}
                            graphic={r.graphic}
                            layer={r.layer}
                            width={120}
                          />
                        ) : (
                          <span class="gallery-blank">No preview yet</span>
                        )}
                        <span class="gallery-name">{g.label}</span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    class="gallery-card"
                    data-testid="add-blank"
                    onClick={() => addItem(newBlank(props.newId()))}
                  >
                    <span class="gallery-blank">Clears the screen</span>
                    <span class="gallery-name">Blank</span>
                  </button>
                  <label class="gallery-setting">
                    <input
                      type="checkbox"
                      data-testid="blank-after-new"
                      checked={doc.settings.blankAfterNew}
                      onChange={(e) =>
                        editor.setBlankAfterNew((e.target as HTMLInputElement).checked)
                      }
                    />
                    Add a Blank after each new graphic
                  </label>
                </div>
              )}
            </div>
            <p class="muted hint">
              Enter takes the next one on the Live tab. Drag a row to move it.
            </p>
          </div>
        </aside>

        <div class="rd-stage">
          <div class="pathbar" data-testid="pathbar">
            {selectedItem && current && isBlank(selectedItem) ? (
              <span class="crumb about" data-testid="crumb-blank">
                <small>Graphic</small>
                <span class="val">Blank: clears the screen</span>
              </span>
            ) : selectedItem && current ? (
              <>
                <label class="crumb">
                  <small>Graphic</small>
                  <select
                    aria-label="Graphic"
                    data-testid="crumb-graphic"
                    value={selectedItem.template}
                    onChange={(e) => switchKind((e.target as HTMLSelectElement).value)}
                  >
                    {Object.values(KINDS).map((k) => (
                      <option value={k.template} key={k.template}>
                        {k.label}
                      </option>
                    ))}
                  </select>
                </label>
                {sportCrumb && selectedItem.sport && (
                  <>
                    <ChevronRight />
                    <label class="crumb">
                      <small>Sport</small>
                      <select
                        aria-label="Sport of this graphic"
                        value={selectedItem.sport}
                        onChange={(e) => {
                          const next = (e.target as HTMLSelectElement).value as Sport;
                          // A new sport means a different game, player and stat list: start from its defaults.
                          change({ sport: next, params: kind!.defaults(env, next) });
                        }}
                      >
                        {sportChoices.map(([key, info]) => (
                          <option value={key} key={key}>
                            {info.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {crumbs.map((crumb) => (
                  <>
                    <ChevronRight />
                    {crumb.options ? (
                      <label class="crumb" key={crumb.id}>
                        <small>{crumb.label}</small>
                        <select
                          aria-label={crumb.label}
                          data-testid={`crumb-${crumb.id}`}
                          value={crumb.current}
                          onChange={(e) =>
                            change(crumb.apply!((e.target as HTMLSelectElement).value))
                          }
                        >
                          {crumb.options.map((o) => (
                            <option value={o.value} key={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : crumb.people ? (
                      <span class="crumb" key={crumb.id}>
                        <small>{crumb.label}</small>
                        <span class="people">
                          {crumb.people.map((person, i) => (
                            <>
                              {i > 0 && <span class="vs"> vs </span>}
                              <button
                                type="button"
                                class="person"
                                data-testid={`crumb-person-${person.side ?? 'player'}`}
                                aria-label={`Change ${person.side ? `the ${person.side} player` : 'the player'}: ${person.name}`}
                                onClick={() => {
                                  setMenuSlot(null);
                                  setSwap({ side: person.side, slotId: person.slotId });
                                }}
                              >
                                {person.name}
                              </button>
                            </>
                          ))}
                        </span>
                      </span>
                    ) : (
                      <span class="crumb about" key={crumb.id}>
                        <small>{crumb.label}</small>
                        <span class="val">{crumb.value}</span>
                      </span>
                    )}
                  </>
                ))}
                {selectedItem.template !== 'corner-bug' && (
                  <>
                    <ChevronRight />
                    <MotionChip
                      item={selectedItem}
                      layer={current?.layer ?? 'full'}
                      auto={autoText}
                      playing={playingId !== null}
                      onPlay={current?.graphic ? playMotion : null}
                      change={change}
                    />
                  </>
                )}
              </>
            ) : (
              <span class="muted">Add a graphic to start.</span>
            )}
            <span class="grow" />
            {selectedItem && (
              <>
                <button
                  type="button"
                  class="ghost"
                  aria-label="Duplicate"
                  title="Duplicate"
                  onClick={() => {
                    const copy = editor.duplicate(selectedItem.id);
                    if (copy) setSelected(copy);
                  }}
                >
                  <CopyIcon /> <span class="t">Duplicate</span>
                </button>
                {hideChoices.some(Boolean) && (
                  <details class="menu hide-menu" data-testid="hide-menu">
                    <summary class="ghost" aria-label="Hide a piece" title="Hide a piece">
                      <EyeOffIcon /> <span class="t">Hide a piece</span>
                    </summary>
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
                  class="ghost"
                  aria-label="Delete"
                  title="Delete"
                  onClick={() => {
                    editor.remove(selectedItem.id);
                    setSelected(null);
                  }}
                >
                  <TrashIcon /> <span class="t">Delete</span>
                </button>
              </>
            )}
            <button
              type="button"
              class="ghost icon"
              aria-label={`Undo ${editor.undoLabel() ?? 'change'}`}
              title={`Undo ${editor.undoLabel() ?? 'change'}`}
              disabled={editor.undoLabel() === null}
              onClick={() => editor.undo()}
            >
              <UndoIcon />
            </button>
            <button
              type="button"
              class="ghost icon"
              aria-label={`Redo${editor.redoLabel() ? ` ${editor.redoLabel()}` : ''}`}
              title={`Redo${editor.redoLabel() ? ` ${editor.redoLabel()}` : ''}`}
              disabled={editor.redoLabel() === null}
              onClick={() => editor.redo()}
            >
              <RedoIcon />
            </button>
          </div>

          {selectedItem && current && (
            <div class="stage-body">
              <div class="stage-wrap">
                <div class="stage-frame" data-testid="stage">
                  <Thumb
                    src={props.thumbSrc}
                    graphic={shown?.graphic ?? null}
                    layer={shown?.layer ?? null}
                    width={1080}
                    onSlots={setSlots}
                    onMotion={setThemeMotion}
                    play={cue}
                    onPlayed={(id) => setPlayingId((now) => (now === id ? null : now))}
                  />
                  {shown?.graphic ? (
                    <SlotLayer
                      item={selectedItem}
                      slots={slots}
                      openId={menuSlot ?? swap?.slotId ?? null}
                      onOpen={openPiece}
                    />
                  ) : (
                    <ShellLayer
                      item={selectedItem}
                      env={env}
                      openId={menuSlot ?? swap?.slotId ?? null}
                      onOpen={openPiece}
                    />
                  )}
                  {hasH && playingId === null && (
                    <button
                      type="button"
                      class={`headline-h${headlineSet ? ' set' : ''}`}
                      data-testid="headline-button"
                      aria-label={headlineSet ? 'Change the headline' : 'Add a headline'}
                      aria-haspopup="dialog"
                      title={headlineSet ? 'Change the headline' : 'Add a headline'}
                      onClick={() => openPiece('headline')}
                    >
                      H
                    </button>
                  )}
                </div>
                {/* The menu and the swap panel float over the right side of the picture, side by side. */}
                {(menuSlot || swap) && (
                  <div class="floaters">
                    {(menuSlot || swap) && (
                      <PieceMenuView
                        item={selectedItem}
                        slotId={menuSlot ?? swap!.slotId}
                        opens={menuOpens}
                        env={env}
                        onChange={change}
                        onSwap={(side) => setSwap({ side, slotId: menuSlot ?? swap!.slotId })}
                        onReview={props.onReview ?? null}
                        onCopy={copyNext}
                        onClose={closePieces}
                      />
                    )}
                    {swap && (
                      <SwapPanel
                        item={selectedItem}
                        side={swap.side}
                        env={env}
                        onPick={(playerId) => {
                          change({
                            params: withPlayer(selectedItem, swap.side, playerId).params,
                          });
                          closePieces();
                        }}
                        onPreview={setPreviewPlayer}
                        onClose={closePieces}
                      />
                    )}
                  </div>
                )}
              </div>
              <div class="stage-foot">
                <span
                  class={`chip status ${current.status}`}
                  data-testid="stage-status"
                  title={current.reasons.map((x) => x.text).join('; ')}
                >
                  {STATUS_TEXT[current.status]}
                  {current.reasons.length > 0 &&
                    `: ${current.reasons.map((x) => x.text).join('; ')}`}
                </span>
                {statsChip && <span class="chip">{statsChip}</span>}
                {currentCache && currentCache.total > 0 && currentCache.missing.length === 0 && (
                  <span class="chip ok">Images saved for offline</span>
                )}
                {current.layer && <span class="chip">{LAYER_TEXT[current.layer]}</span>}
                <span class="grow" />
                <span class="hint">{hint}</span>
              </div>
              {fixSlots.length > 0 && (
                <div class="fix-pieces" data-testid="fix-pieces">
                  <span class="muted">Nothing typed yet:</span>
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
                      {`Add ${slot.label.toLowerCase()}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
