import { createPortal } from 'preact/compat';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Director } from '../live/index.ts';
import { loadEpisode, newerVersion, unload, type Mismatch } from '../load/index.ts';
import type { EpisodeInfo, EpisodeStamp, EpisodeTransport } from '../publish/index.ts';
import type { Store } from '../state/index.ts';
import { useStoreDoc } from './hooks.ts';

// Load, in the control room: which version is running, the versions on offer, and the notice when
// the producer publishes again mid-show. Loading and accepting are always a click, never automatic,
// and neither touches a graphic that is on air: what is on air lives in the output and the link, not
// in the rundown, so a new version only changes what Enter will take next.

export interface LoadPanelProps {
  store: Store;
  /** Null when there is no shared folder or bridge to ask. */
  transport: EpisodeTransport | null;
  /** The snapshot week and season data version this PC has. */
  here: EpisodeStamp;
  director: Director;
  /** The preview's item id, so the preview stays on the same item after a new version. */
  previewItemId: () => string | null;
  /** The name of this PC's own active rundown, for when nothing is loaded. */
  ownRundown: string | null;
  /** How often to look for a new version, in milliseconds. */
  pollMs?: number;
  /** Where the version menu goes in the top bar. Without one it is drawn here, above the notices. */
  barSlot?: HTMLElement | null;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const itemCount = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

export function LoadPanel(props: LoadPanelProps) {
  const { store, transport, here, director } = props;
  const doc = useStoreDoc(store);
  const [versions, setVersions] = useState<EpisodeInfo[]>([]);
  const [problems, setProblems] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ number: number; reasons: Mismatch[] } | null>(null);
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const alive = useRef(true);
  const menu = useRef<HTMLDetailsElement>(null);

  const refresh = async () => {
    if (!transport) return;
    try {
      const listing = await transport.list();
      if (!alive.current) return;
      setVersions(listing.episodes);
      setProblems(listing.problems);
      setError(null);
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    alive.current = true;
    void refresh();
    const timer = setInterval(() => void refresh(), props.pollMs ?? 15_000);
    const onFocus = () => void refresh();
    addEventListener('focus', onFocus);
    return () => {
      alive.current = false;
      clearInterval(timer);
      removeEventListener('focus', onFocus);
    };
  }, [transport]);

  const loaded = doc.loaded;
  const newer = newerVersion(loaded, versions);
  const pick = chosen ?? versions[0]?.number ?? null;

  const run = async (number: number, confirmed = false) => {
    if (!transport || busy) return;
    setBusy(true);
    setNote(null);
    const keep = props.previewItemId();
    try {
      const result = await loadEpisode({ store, transport, number, here, confirmed });
      if (result.status === 'mismatch') {
        setPending({ number, reasons: result.reasons });
        return;
      }
      setPending(null);
      if (menu.current) menu.current.open = false;
      // Stay on the same item when it is still there, else where the preview was.
      const items = store.get().loaded?.items ?? [];
      const at = items.findIndex((i) => (i as { id?: unknown } | null)?.id === keep);
      director.select(at >= 0 ? at : director.getState().index);
      setNote({
        kind: 'ok',
        text: `Loaded version ${result.number}.${
          result.droppedFixes > 0
            ? ` ${result.droppedFixes} quick fix${result.droppedFixes === 1 ? '' : 'es'} on this PC dropped.`
            : ''
        } Nothing on air was touched.`,
      });
    } catch (e) {
      setNote({
        kind: 'error',
        text: `Not loaded: ${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  const fixes = doc.quickFixes.length;
  const running = loaded
    ? { label: `Version ${loaded.number}`, when: time(loaded.publishedAt) }
    : props.ownRundown
      ? { label: "This PC's rundown", when: props.ownRundown }
      : { label: 'No rundown yet', when: '' };
  const showNewer = newer && !pending && dismissed !== newer.number;

  const versionMenu = (
    <details class={`menu version-menu${showNewer ? ' has-new' : ''}`} ref={menu}>
      <summary data-testid="version-button" title="Which version is running, and the others">
        <span class="label" data-testid="load-running">
          <b>{running.label}</b>
          {running.when && <span class="when"> · {running.when}</span>}
        </span>
        {showNewer && <span class="tag new">NEW</span>}
        <span class="caret" aria-hidden="true" />
      </summary>
      <div class="menu-body version-body" data-testid="load">
        {!transport ? (
          <p class="note" data-testid="load-none">
            Versions come from a shared folder or the bridge. Choose a folder in the bar above, or
            open this page from the bridge.
          </p>
        ) : (
          <>
            <div class="vhead">Versions published this week</div>
            <div class="vlist" data-testid="versions">
              {versions.length === 0 && <p class="note">(none published)</p>}
              {versions.map((v) => (
                <button
                  type="button"
                  key={v.number}
                  data-testid={`version-${v.number}`}
                  class={`vrow${loaded?.number === v.number ? ' running' : ''}${chosen === v.number ? ' picked' : ''}`}
                  aria-pressed={pick === v.number}
                  onClick={() => setChosen(v.number)}
                >
                  <span class="what">
                    <b>
                      Version {v.number} · {itemCount(v.items)}
                    </b>
                    <span class="sub">
                      {time(v.publishedAt)} · {v.machineName || 'unknown PC'} · week {v.stamp.week}
                    </span>
                  </span>
                  {loaded?.number === v.number ? (
                    <span class="tag running">RUNNING</span>
                  ) : (
                    newer?.number === v.number && <span class="tag new">NEW</span>
                  )}
                </button>
              ))}
            </div>
            <div class="vactions">
              <button
                type="button"
                class="primary"
                disabled={pick === null || busy}
                onClick={() => pick !== null && void run(pick)}
              >
                {pick !== null && loaded?.number === pick
                  ? 'Load again'
                  : `Load version ${pick ?? ''}`.trim()}
              </button>
              <button type="button" onClick={() => void refresh()}>
                Check for new versions
              </button>
            </div>
            <p class="vnote">
              Loading never changes what is on air. It changes what Enter takes next.
            </p>
          </>
        )}
        {problems.length > 0 && (
          <p class="note" data-testid="load-problems">
            Skipped: {problems.join(' · ')}
          </p>
        )}
        {loaded && (
          <button
            type="button"
            class="vplain"
            onClick={() => {
              unload(store);
              setNote({ kind: 'ok', text: "Back to this PC's own rundown." });
              if (menu.current) menu.current.open = false;
            }}
          >
            Use this PC's rundown instead
          </button>
        )}
      </div>
    </details>
  );

  return (
    <>
      {props.barSlot ? createPortal(versionMenu, props.barSlot) : versionMenu}
      <section class="load" aria-label="Episode version notices">
        {error && (
          <p class="banner warn" role="status" data-testid="load-error">
            Could not look for versions: {error}
          </p>
        )}

        {newer && showNewer && (
          <div class="banner warn" role="status" data-testid="new-version">
            <span class="dot" aria-hidden="true" />
            <span class="text">
              {loaded ? (
                <>
                  <b>Version {newer.number}</b> was published by {newer.machineName || 'another PC'}{' '}
                  at {time(newer.publishedAt)}. You are still on version {loaded.number}, and
                  nothing on air has changed.
                </>
              ) : (
                <>
                  <b>Version {newer.number}</b> is ready to load.
                </>
              )}
              {fixes > 0 &&
                ` Quick fixes on this PC (${fixes}) are dropped when you load it, because they belong to the version they were made on.`}
            </span>
            <button type="button" disabled={busy} onClick={() => void run(newer.number)}>
              Load version {newer.number}
            </button>
            <button type="button" onClick={() => setDismissed(newer.number)}>
              Not now
            </button>
          </div>
        )}

        {pending && (
          <div class="banner error" role="alert" data-testid="mismatch">
            <p>
              <strong>Version {pending.number} does not match this PC's data.</strong>
            </p>
            <ul>
              {pending.reasons.map((r) => (
                <li key={r.text}>{r.text}</li>
              ))}
            </ul>
            <button type="button" disabled={busy} onClick={() => void run(pending.number, true)}>
              Load anyway
            </button>{' '}
            <button type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        )}

        {note && (
          <p class={`message ${note.kind}`} role="status" data-testid="load-note">
            {note.text}
          </p>
        )}
      </section>
    </>
  );
}
