import type { ControlLink, LayerName, ProgramState, TransportStatus } from '@extra-point/messaging';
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
import { useChanges, useStoreDoc } from './hooks.ts';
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

  return (
    <div class={`live ${focused ? 'focused' : 'unfocused'}`} data-testid="live">
      <div class="live-status" role="status">
        <span class={`pill ${status}`} data-testid="link-status">
          {props.transportKind === 'bridge' ? 'Bridge' : 'This browser'}: {STATUS_TEXT[status]}
        </span>
        <span class="pill" data-testid="output-seen">
          {outputSeen
            ? `Output seen ${new Date(outputSeen).toLocaleTimeString()}`
            : 'No output seen yet'}
        </span>
        {data && <span class="pill">Data: week {data.snapshot.meta.week}</span>}
        <span class="pill clock" data-testid="clock">
          {clock}
        </span>
        <span class={`pill keys ${focused ? 'on' : 'off'}`} data-testid="keys-state">
          {focused ? 'Keys on' : 'Keys OFF: click this page'}
        </span>
      </div>

      <LoadPanel
        store={store}
        transport={props.transport}
        here={props.here}
        director={director}
        previewItemId={() => items[director.getState().index]?.itemId ?? null}
        ownRundown={props.ownRundown}
        {...(props.pollMs ? { pollMs: props.pollMs } : {})}
      />

      {props.data === null && (
        <p class="banner error" role="alert">
          {props.dataError ?? 'No data is loaded.'} No rundown item can be drawn. Clear and panic
          still work, and{' '}
          <a href={`?${new URLSearchParams([...props.sharedParams, ['classic', '1']]).toString()}`}>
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

      <div class={`live-grid ${sideOpen ? 'side-open' : 'side-closed'}`}>
        <section class="panel live-rundown" aria-label="Rundown">
          <h2>Rundown</h2>
          {items.length === 0 ? (
            <p class="note" data-testid="live-empty">
              The rundown is empty. Build one on the Rundown screen.
            </p>
          ) : (
            <ol class="live-items" data-testid="live-items">
              {items.map((item, index) => {
                const air = item.graphic ? onAirIds.has(item.graphic.id) : false;
                return (
                  <li
                    key={item.itemId}
                    class={`live-item ${item.status} ${index === state.index ? 'preview' : ''} ${
                      air ? 'air' : ''
                    }`}
                    data-testid={`live-item-${index + 1}`}
                    onClick={() => director.select(index)}
                  >
                    <span class="num">{index + 1}</span>
                    <span class="what">{item.title}</span>
                    {item.fixed && (
                      <span class="badge local" title="Fixed on this PC only">
                        Local
                      </span>
                    )}
                    {air && <span class="badge air">ON AIR</span>}
                    {index === state.index && !air && <span class="badge next">NEXT</span>}
                    <span class={`status ${item.status}`}>{STATUS_WORD[item.status]}</span>
                  </li>
                );
              })}
              {state.index >= items.length && (
                <li class="live-item end preview" data-testid="live-end">
                  <span class="what">End of the rundown</span>
                </li>
              )}
            </ol>
          )}
        </section>

        <section class="panel live-center" aria-label="Preview and program">
          <div class="live-panes">
            <div class="live-pane">
              <h2>
                Preview{' '}
                <span class="muted" data-testid="preview-title">
                  {preview ? `${state.index + 1}. ${preview.title}` : 'nothing'}
                </span>
                {state.digits && (
                  <span class="digits" data-testid="digits">
                    Go to item {state.digits}…
                  </span>
                )}
              </h2>
              <div class="live-frame">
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
              <h2>
                Program <span class="muted">what is on air</span>
              </h2>
              <div class="live-frame program" data-testid="program">
                <ProgramFrame
                  src={`${outputUrl('transparent', props.sharedParams, location.href)}&bg=checker`}
                />
              </div>
            </div>
          </div>

          <div class="actions live-actions">
            <button class="take" onClick={() => director.take()} data-testid="take">
              Take <kbd>Enter</kbd>
            </button>
            <button onClick={() => director.update()}>
              Update on air <kbd>U</kbd>
            </button>
            <button onClick={() => director.toggleBug()}>
              Bug <kbd>B</kbd>
            </button>
            <button onClick={() => director.toggleGuide()} aria-pressed={state.guide}>
              Guide <kbd>G</kbd>
            </button>
          </div>
          <p
            class={`message ${state.message?.kind ?? ''}`}
            role="status"
            aria-live="polite"
            data-testid="message"
          >
            {state.message?.text ?? 'Press Enter to take the preview item.'}
          </p>

          <p class="hint">
            <kbd>Esc</kbd> clears the last thing taken. <kbd>Shift</kbd>+<kbd>Esc</kbd> (or Clear,
            top right) cuts everything. <kbd>↑</kbd> <kbd>↓</kbd> move the preview. A number then{' '}
            <kbd>Enter</kbd> jumps to that item.
          </p>
          {onAirCount > 0 && (
            <p class="note" data-testid="on-air-count">
              {onAirCount} graphic{onAirCount === 1 ? '' : 's'} on air.
            </p>
          )}
          {/* Low on the screen, away from Take: taking one layer off air is not what Enter does. */}
          <ul class="layers">
            {(['full', 'lower', 'bug'] as const).map((layer) => {
              const held = program.layers[layer];
              return (
                <li key={layer} data-testid={`layer-${layer}`}>
                  <span class="layer-name">{LAYER_NAMES[layer]}</span>
                  <span class="layer-what">{held ? `${held.template} (${held.id})` : '—'}</span>
                  <button disabled={!held} onClick={() => director.clear(layer)}>
                    Clear
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {sideOpen ? (
          <section class="panel live-side" aria-label="Quick fix" id="live-side">
            <button
              type="button"
              class="rail-toggle"
              aria-expanded="true"
              aria-controls="live-side"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleSide();
              }}
            >
              Hide this column ▸
            </button>
            <QuickFix
              item={preview}
              source={
                preview ? (props.rundownItems.find((i) => i.id === preview.itemId) ?? null) : null
              }
              fixes={doc.quickFixes}
              store={store}
              newId={props.newId}
            />
            <details>
              <summary>Output addresses</summary>
              <OutputLinks shared={props.sharedParams} kind={props.transportKind} />
            </details>
            <h2>Output log</h2>
            {logs.length === 0 ? (
              <p class="note">
                Nothing reported. Problems with a graphic show here, never on screen.
              </p>
            ) : (
              <ul class="log" data-testid="log">
                {logs.map((entry, i) => (
                  <li key={i} class={entry.level}>
                    <time>{new Date(entry.at).toLocaleTimeString()}</time> {entry.text}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : (
          <section class="live-rail" aria-label="Quick fix">
            <button
              type="button"
              class="rail-toggle"
              aria-expanded="false"
              aria-controls="live-side"
              title="Open Quick fix, output addresses and the log"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleSide();
              }}
            >
              ◂<span class="vert">Quick fix</span>
              {fixedHere > 0 && <span class="badge local">Local</span>}
              {problems > 0 && (
                <span class="badge air" title="Problems reported by the output">
                  {problems}
                </span>
              )}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}

function QuickFix(props: {
  item: LiveItem | null;
  source: RundownItem | null;
  fixes: readonly { itemId: string; field: string; value: unknown }[];
  store: Store;
  newId: () => string;
}) {
  const { item, source, store } = props;
  const fields = useMemo(() => (item?.graphic ? dataFields(item.graphic.data) : []), [item]);
  if (!item || !source)
    return (
      <>
        <h2>Quick fix</h2>
        <p class="note">Pick an item to fix its text. Fixes stay on this PC.</p>
      </>
    );
  const mine = props.fixes.filter((f) => f.itemId === item.itemId);
  const valueOf = (field: string) => mine.find((f) => f.field === field)?.value;
  const save = (field: string, value: string) =>
    setQuickFix(store, item.itemId, field, value, { newId: props.newId });
  const typed = typedFields(source.template);
  const dataFix = mine.filter((f) => f.field.startsWith('data.'));

  return (
    <div data-testid="quickfix">
      <h2>
        Quick fix <span class="badge local">Local</span>
      </h2>
      <p class="muted">{item.title}</p>
      {typed.length === 0 && dataFix.length === 0 && (
        <p class="note">This item has no typed text. Pick a field below to change it.</p>
      )}
      {typed.map(({ field, label }) => (
        <label class="field" key={field}>
          {label}
          <input
            type="text"
            value={String(valueOf(`text.${field}`) ?? source.text[field] ?? '')}
            onInput={(e) => save(`text.${field}`, e.currentTarget.value)}
          />
          {valueOf(`text.${field}`) !== undefined && (
            <button
              type="button"
              onClick={() => removeQuickFix(store, item.itemId, `text.${field}`)}
            >
              Undo fix
            </button>
          )}
        </label>
      ))}
      {dataFix.map((fix) => (
        <label class="field" key={fix.field}>
          {fix.field.slice('data.'.length).split('.').join(' › ')}
          <input
            type="text"
            value={String(fix.value ?? '')}
            onInput={(e) => save(fix.field, e.currentTarget.value)}
          />
          <button type="button" onClick={() => removeQuickFix(store, item.itemId, fix.field)}>
            Undo fix
          </button>
        </label>
      ))}
      {fields.length > 0 && (
        <label class="field">
          Fix another field
          <select
            value=""
            onChange={(e) => {
              const next = e.currentTarget.value;
              const f = fields.find((x) => x.path === next);
              if (f && valueOf(`data.${next}`) === undefined) save(`data.${next}`, f.value);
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
      <p class="hint">
        A fix changes the next take. To change what is already on air, press <kbd>U</kbd>.
      </p>
    </div>
  );
}
