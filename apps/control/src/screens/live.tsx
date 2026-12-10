import type { ControlLink, LayerName, ProgramState, TransportStatus } from '@extra-point/messaging';
import { createPortal } from 'preact/compat';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { outputUrl, OutputLinks } from '../app.tsx';
import type { LoadedData } from '../data.ts';
import {
  dataFields,
  removeQuickFix,
  setQuickFix,
  typedFields,
  type Director,
  type LiveItem,
} from '../live/index.ts';
import type { EpisodeStamp, EpisodeTransport } from '../publish/index.ts';
import type { RundownItem } from '../rundown/item.ts';
import type { Store } from '../state/index.ts';
import { BLANK } from '../rundown/item.ts';
import { KINDS } from '../rundown/kinds.ts';
import { useChanges, useStoreDoc } from './hooks.ts';
import { ChevronLeft, ChevronRight, CloseIcon } from './icons.tsx';
import { LoadPanel } from './load-panel.tsx';
import { ProgramFrame, Thumb } from './thumb.tsx';

// The Live screen: the rundown on the left, Preview and Program in the middle, Quick fix on the
// right. Keys act here and nowhere else. Preview is the output page in its static mode; Program is
// the real output page connected through the real transport, so it shows what is actually on air.

export interface LiveScreenProps {
  link: ControlLink;
  director: Director;
  items: readonly LiveItem[];
  /** The rundown's own items, for the typed text a quick fix starts from. */
  rundownItems: readonly RundownItem[];
  data: LoadedData | null;
  /** Why the data did not load, when it did not. */
  dataError?: string | null;
  store: Store;
  transportKind: 'bridge' | 'broadcast';
  sharedParams: URLSearchParams;
  /** The output page in static mode, for the preview. */
  previewSrc: string;
  newId: () => string;
  /** Where published versions come from. Null when there is none. */
  transport: EpisodeTransport | null;
  /** The snapshot week and season data version this PC has, to check a version against. */
  here: EpisodeStamp;
  /** The name of this PC's own active rundown. */
  ownRundown: string | null;
  pollMs?: number;
  /** Where Live puts its version menu and status chips in the top bar. */
  barSlot?: HTMLElement | null;
  now?: () => number;
  /** Test seam: whether this window has focus. */
  hasFocus?: () => boolean;
}

const SIDE_KEY = 'xp-live-side';
const LAYER_NAMES: Record<LayerName, string> = {
  bug: 'Bug',
  lower: 'Lower third',
  full: 'Full screen',
};
const STATUS_TEXT: Record<TransportStatus, string> = {
  open: 'Connected',
  connecting: 'Connecting…',
  closed: 'Disconnected',
};
const STATUS_WORD = { ready: 'Ready', warning: 'Warning', blocked: 'Blocked' } as const;
const DOT_OF: Record<TransportStatus, string> = { open: 'ok', connecting: 'warn', closed: 'bad' };

function useClock(now: () => number): string {
  const [text, setText] = useState(() => new Date(now()).toLocaleTimeString());
  useEffect(() => {
    const id = setInterval(() => setText(new Date(now()).toLocaleTimeString()), 1000);
    return () => clearInterval(id);
  }, [now]);
  return text;
}

export function LiveScreen(props: LiveScreenProps) {
  const { link, director, items, data, store } = props;
  const now = props.now ?? Date.now;
  useChanges(director.subscribe);
  const doc = useStoreDoc(store);
  const clock = useClock(now);

  const [program, setProgram] = useState<ProgramState>(link.state());
  const [status, setStatus] = useState<TransportStatus>(link.status);
  const [outputSeen, setOutputSeen] = useState<number | null>(null);
  const [logs, setLogs] = useState<{ at: number; level: string; text: string }[]>([]);
  // The right-hand column (Quick fix, addresses, log) folds into a narrow rail so Preview and
  // Program get the room. The choice is remembered on this PC.
  const [sideOpen, setSideOpen] = useState(() => {
    try {
      return localStorage.getItem(SIDE_KEY) === 'open';
    } catch {
      return false;
    }
  });
  const toggleSide = () =>
    setSideOpen((open) => {
      try {
        localStorage.setItem(SIDE_KEY, open ? 'closed' : 'open');
      } catch {
        // Not remembered, which is fine.
      }
      return !open;
    });
  // What Quick fix says after a change, until something else is said.
  const [fixNote, setFixNote] = useState<string | null>(null);
  const readFocus = props.hasFocus ?? (() => document.hasFocus());
  const [focused, setFocused] = useState(readFocus());

  useEffect(() => {
    setStatus(link.status);
    setProgram(link.state());
    const offs = [
      link.onState(setProgram),
      link.onStatus(setStatus),
      link.onOutputConnected(() => setOutputSeen(now())),
      link.onLog((level, text) =>
        setLogs((old) => [{ at: now(), level, text }, ...old].slice(0, 50)),
      ),
    ];
    return () => offs.forEach((off) => off());
  }, [link]);

  // The window's focus decides whether keys reach this page, so it is shown, large and plain.
  useEffect(() => {
    const sync = () => setFocused(readFocus());
    addEventListener('focus', sync);
    addEventListener('blur', sync);
    sync();
    return () => {
      removeEventListener('focus', sync);
      removeEventListener('blur', sync);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (director.handleKey(event)) event.preventDefault();
      // Esc in a text box leaves the box, so the next Esc can clear.
      else if (event.key === 'Escape' && event.target instanceof HTMLElement) event.target.blur();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [director]);

  const state = director.getState();
  const preview = items[state.index] ?? null;
  // A new message from the director, or another item in the preview, ends the Quick fix note.
  useEffect(() => setFixNote(null), [state.message, state.index]);
  const onAirIds = new Set(
    Object.values(program.layers)
      .filter((g): g is NonNullable<typeof g> => g !== null)
      .map((g) => g.id),
  );
  const onAirCount = onAirIds.size;
  const fixedHere = preview ? doc.quickFixes.filter((f) => f.itemId === preview.itemId).length : 0;
  const problems = logs.filter((l) => l.level !== 'info').length;
  const ageDays = data
    ? Math.floor((now() - Date.parse(data.snapshot.meta.generatedAt)) / 86_400_000)
    : 0;

  const kindOf = (itemId: string) => {
    const template = props.rundownItems.find((i) => i.id === itemId)?.template;
    if (template === BLANK) return 'Clears the screen';
    return template ? (KINDS[template]?.label ?? template) : '';
  };
  const onAirWhat = (layer: LayerName) => {
    const held = program.layers[layer];
    if (!held) return null;
    const item = items.find((i) => i.graphic?.id === held.id);
    if (!item) return `${held.template} (${held.id})`;
    const kind = kindOf(item.itemId);
    // "Lower third: Sam Rivera" already says what it is.
    return !kind || item.title.toLowerCase().startsWith(kind.toLowerCase())
      ? item.title
      : `${kind} · ${item.title}`;
  };
  const message = fixNote ?? state.message?.text ?? 'Press Enter to take the preview item.';
  const messageKind = fixNote ? 'ok' : (state.message?.kind ?? '');
  const barSlot = props.barSlot ?? null;

  // The status chips go in the top bar, beside the version menu (which LoadPanel puts there).
  const chips = (
    <>
      <span class="chip" data-testid="link-status">
        <span class={`dot ${DOT_OF[status]}`} aria-hidden="true" />
        {props.transportKind === 'bridge' ? 'Bridge' : 'This browser'}
        {status === 'open' ? (
          <span class="sr">: {STATUS_TEXT[status]}</span>
        ) : (
          `: ${STATUS_TEXT[status]}`
        )}
      </span>
      <span class="chip" data-testid="output-seen">
        <span class={`dot ${outputSeen ? 'ok' : 'off'}`} aria-hidden="true" />
        {outputSeen
          ? `Output seen ${new Date(outputSeen).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
          : 'No output seen yet'}
      </span>
      <span class={`chip keys ${focused ? 'on' : 'off'}`} data-testid="keys-state">
        <span class={`dot ${focused ? 'ok' : 'bad'}`} aria-hidden="true" />
        {focused ? 'Keys on' : 'Keys off: click this page'}
      </span>
    </>
  );

  return (
    <div class={`live ${focused ? 'focused' : 'unfocused'}`} data-testid="live">
      <div class={`live-grid ${sideOpen ? 'side-open' : 'side-closed'}`}>
        <section class="live-rundown" aria-label="Rundown">
          <div class="list-head">
            <strong>Rundown</strong>
            <span class="summary">
              {items.length} item{items.length === 1 ? '' : 's'} · {onAirCount} on air
            </span>
          </div>
          {items.length === 0 ? (
            <p class="note" data-testid="live-empty">
              The rundown is empty. Build one on the Rundown screen.
            </p>
          ) : (
            <ol class="live-items" data-testid="live-items">
              {items.map((item, index) => {
                const air = item.graphic ? onAirIds.has(item.graphic.id) : false;
                const sub =
                  item.status === 'blocked' && item.reasons[0]
                    ? item.reasons[0].text
                    : item.status === 'warning'
                      ? `Warning: ${item.reasons.map((r) => r.text).join('; ')}`
                      : kindOf(item.itemId);
                return (
                  <li
                    key={item.itemId}
                    class={`live-item ${item.status} ${index === state.index ? 'previewed' : ''} ${
                      air ? 'air' : ''
                    }`}
                    data-testid={`live-item-${index + 1}`}
                    onClick={() => director.select(index)}
                  >
                    <span class="num">{index + 1}</span>
                    <Thumb
                      src={props.previewSrc}
                      graphic={item.graphic}
                      layer={item.layer}
                      width={96}
                    />
                    <div class="what">
                      <div class="title">{item.title}</div>
                      <div class={`sub ${item.status}`}>
                        {air && <span class="tag air">ON AIR</span>}
                        {index === state.index && !air && <span class="tag next">NEXT</span>}
                        {item.fixed && (
                          <span class="tag local" title="Fixed on this PC only">
                            Local
                          </span>
                        )}
                        <span class="text">{sub}</span>
                      </div>
                    </div>
                    <span class={`dot ${item.status}`} title={STATUS_WORD[item.status]} />
                    <span class="sr">{STATUS_WORD[item.status]}</span>
                  </li>
                );
              })}
              {state.index >= items.length && (
                <li class="live-item end previewed" data-testid="live-end">
                  <span class="what">End of the rundown</span>
                </li>
              )}
            </ol>
          )}
          <p class="list-foot muted">Click a row to preview it. Up and Down move the preview.</p>
        </section>

        <section class="live-center" aria-label="Preview and program">
          <LoadPanel
            store={store}
            transport={props.transport}
            here={props.here}
            director={director}
            previewItemId={() => items[director.getState().index]?.itemId ?? null}
            ownRundown={props.ownRundown}
            barSlot={barSlot}
            {...(props.pollMs ? { pollMs: props.pollMs } : {})}
          />

          {props.data === null && (
            <p class="banner error" role="alert">
              {props.dataError ?? 'No data is loaded.'} No rundown item can be drawn. Clear and
              panic still work, and{' '}
              <a
                href={`?${new URLSearchParams([...props.sharedParams, ['classic', '1']]).toString()}`}
              >
                the basic page
              </a>{' '}
              can still take a lower third.
            </p>
          )}
          {data?.demo && (
            <p class="banner warn" role="status">
              Demo data. These games and scores are samples, not real results.
            </p>
          )}
          {data && ageDays >= 8 && (
            <p class="banner warn" role="status">
              This data is {ageDays} days old. Check that the weekly pull is running.
            </p>
          )}

          <div class="live-panes">
            <div class="live-pane">
              <div class="pane-head">
                <span class="label is-preview" data-testid="preview-label">
                  Preview{preview ? ` · ${state.index + 1}` : ''}
                  {state.digits && (
                    <span class="digits" data-testid="digits">
                      Go to item {state.digits}…
                    </span>
                  )}
                </span>
                <span class="title">
                  <span data-testid="preview-title">{preview ? preview.title : 'nothing'}</span>
                  {preview && ' · Enter takes this'}
                </span>
              </div>
              <div class="live-frame frame-preview">
                <Thumb
                  src={props.previewSrc}
                  graphic={preview?.graphic ?? null}
                  layer={preview?.layer ?? null}
                  width={560}
                  guide={state.guide}
                />
              </div>
              {preview && preview.reasons.length > 0 && (
                <ul class="reasons" data-testid="preview-reasons">
                  {preview.reasons.map((r) => (
                    <li key={r.text} class={r.level}>
                      {r.text}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div class="live-pane">
              <div class="pane-head">
                <span class="label is-program">Program · on air</span>
                <span class="title" data-testid="on-air-count">
                  {onAirCount === 0
                    ? 'Nothing on air'
                    : `${onAirCount} graphic${onAirCount === 1 ? '' : 's'} on air`}
                </span>
              </div>
              <div
                class={`live-frame frame-program${onAirCount > 0 ? ' on' : ''}`}
                data-testid="program"
              >
                <ProgramFrame
                  src={`${outputUrl('transparent', props.sharedParams, location.href)}&bg=checker`}
                />
              </div>
            </div>
          </div>

          <div class="take-row">
            <button class="take" onClick={() => director.take()} data-testid="take">
              Take <kbd>Enter</kbd>
            </button>
            <button type="button" class="ghost" onClick={() => director.update()}>
              Update on air <kbd>U</kbd>
            </button>
            <button type="button" class="ghost" onClick={() => director.toggleBug()}>
              Bug <kbd>B</kbd>
            </button>
            <button
              type="button"
              class="ghost"
              onClick={() => director.toggleGuide()}
              aria-pressed={state.guide}
            >
              Guide <kbd>G</kbd>
            </button>
            <span class="grow" />
            <span class="clock" data-testid="clock">
              {clock}
            </span>
          </div>
          <p
            class={`message ${messageKind}`}
            role="status"
            aria-live="polite"
            data-testid="message"
          >
            {message}
          </p>

          <p class="hint">
            <kbd>Esc</kbd> clears the last thing taken · <kbd>Shift+Esc</kbd> (or Clear, top right)
            cuts everything · Up and Down move the preview · a number then Enter jumps to that item
          </p>

          {/* Low on the screen, away from Take: taking one layer off air is not what Enter does. */}
          <div class="layers-block">
            <div class="layers-head">On air · clear one layer</div>
            <ul class="layers">
              {(['full', 'lower', 'bug'] as const).map((layer) => {
                const held = program.layers[layer];
                return (
                  <li key={layer} data-testid={`layer-${layer}`}>
                    <span class={`dot ${held ? 'bad' : 'off'}`} aria-hidden="true" />
                    <span class="layer-name">{LAYER_NAMES[layer]}</span>
                    <span class="layer-what">{held ? onAirWhat(layer) : '—'}</span>
                    <button type="button" disabled={!held} onClick={() => director.clear(layer)}>
                      Clear
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {sideOpen ? (
          <section class="live-side" aria-label="Quick fix" id="live-side">
            <div class="side-head">
              <strong>Quick fix</strong>
              <span class="tag local">Local</span>
              <span class="grow" />
              <button
                type="button"
                class="iconbtn rail-toggle"
                aria-expanded="true"
                aria-controls="live-side"
                aria-label="Hide Quick fix"
                title="Hide Quick fix"
                onClick={(e) => {
                  e.currentTarget.blur();
                  toggleSide();
                }}
              >
                <CloseIcon />
              </button>
            </div>
            <QuickFix
              item={preview}
              source={
                preview ? (props.rundownItems.find((i) => i.id === preview.itemId) ?? null) : null
              }
              fixes={doc.quickFixes}
              store={store}
              newId={props.newId}
              onFixed={(what) =>
                setFixNote(
                  preview?.graphic && onAirIds.has(preview.graphic.id)
                    ? `Fixed: ${what} (this PC only). Update on air to show it.`
                    : `Fixed: ${what} (this PC only). The next take shows it.`,
                )
              }
            />
            <details class="side-row">
              <summary>
                Output addresses <ChevronRight />
              </summary>
              <OutputLinks shared={props.sharedParams} kind={props.transportKind} />
            </details>
            <div class="log-head">Output log</div>
            {logs.length === 0 ? (
              <p class="note">
                Nothing reported. Problems with a graphic show here, never on screen.
              </p>
            ) : (
              <ul class="log" data-testid="log">
                {logs.map((entry, i) => (
                  <li key={i} class={entry.level}>
                    <time>
                      {new Date(entry.at).toLocaleTimeString([], {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </time>{' '}
                    <span>{entry.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section class="live-rail" aria-label="Quick fix">
            <button
              type="button"
              class="iconbtn rail-toggle"
              aria-expanded="false"
              aria-controls="live-side"
              aria-label="Open Quick fix"
              title="Open Quick fix, output addresses and the log"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleSide();
              }}
            >
              <ChevronLeft />
            </button>
            <span class="vert">Quick fix</span>
            {fixedHere > 0 && <span class="tag local">Local</span>}
            {problems > 0 && (
              <span class="tag air" title="Problems reported by the output">
                {problems}
              </span>
            )}
          </section>
        )}
      </div>
      {/* After the version menu, which LoadPanel puts in the bar first. */}
      {barSlot ? createPortal(chips, barSlot) : <div class="live-status">{chips}</div>}
    </div>
  );
}

function QuickFix(props: {
  item: LiveItem | null;
  source: RundownItem | null;
  fixes: readonly { itemId: string; field: string; value: unknown }[];
  store: Store;
  newId: () => string;
  /** Told what was just fixed, in words. */
  onFixed: (what: string) => void;
}) {
  const { item, source, store } = props;
  const fields = useMemo(() => (item?.graphic ? dataFields(item.graphic.data) : []), [item]);
  if (!item || !source)
    return (
      <div class="qf" data-testid="quickfix-none">
        <p class="note">Pick an item to fix its text. Fixes stay on this PC.</p>
      </div>
    );
  const mine = props.fixes.filter((f) => f.itemId === item.itemId);
  const valueOf = (field: string) => mine.find((f) => f.field === field)?.value;
  const save = (field: string, value: string, what: string) => {
    setQuickFix(store, item.itemId, field, value, { newId: props.newId });
    props.onFixed(what);
  };
  const typed = typedFields(source.template);
  const dataFix = mine.filter((f) => f.field.startsWith('data.'));
  const mark = (fixed: boolean) => fixed && <span class="fixed-mark">fixed on this PC</span>;

  return (
    <div class="qf" data-testid="quickfix">
      <p class="muted qf-item">
        {item.title}
        <br />
        Fixes stay on this PC, never in the rundown.
      </p>
      {typed.length === 0 && dataFix.length === 0 && (
        <p class="note">This item has no typed text. Pick a field below to change it.</p>
      )}
      {typed.map(({ field, label }) => (
        <label class="field" key={field}>
          <span class="field-label">
            {label}
            {mark(valueOf(`text.${field}`) !== undefined)}
          </span>
          <input
            type="text"
            value={String(valueOf(`text.${field}`) ?? source.text[field] ?? '')}
            onInput={(e) => save(`text.${field}`, e.currentTarget.value, label.toLowerCase())}
          />
        </label>
      ))}
      {dataFix.map((fix) => {
        const label = fix.field.slice('data.'.length).split('.').join(' › ');
        return (
          <label class="field" key={fix.field}>
            <span class="field-label">
              {label}
              {mark(true)}
            </span>
            <input
              type="text"
              value={String(fix.value ?? '')}
              onInput={(e) => save(fix.field, e.currentTarget.value, label)}
            />
          </label>
        );
      })}
      {fields.length > 0 && (
        <label class="field">
          <span class="field-label">Fix another field</span>
          <select
            value=""
            onChange={(e) => {
              const next = e.currentTarget.value;
              const f = fields.find((x) => x.path === next);
              if (f && valueOf(`data.${next}`) === undefined)
                save(`data.${next}`, f.value, f.label.toLowerCase());
            }}
          >
            <option value="">Choose a field…</option>
            {fields
              .filter((f) => valueOf(`data.${f.path}`) === undefined)
              .map((f) => (
                <option value={f.path} key={f.path}>
                  {f.label}: {f.value.slice(0, 30)}
                </option>
              ))}
          </select>
        </label>
      )}
      {mine.length > 0 && (
        <button
          type="button"
          class="reset-fix"
          onClick={() => mine.forEach((f) => removeQuickFix(store, item.itemId, f.field))}
        >
          Reset this fix
        </button>
      )}
    </div>
  );
}
