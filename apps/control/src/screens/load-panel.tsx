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
}

const time = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const describe = (e: EpisodeInfo) =>
  `Version ${e.number} · ${e.name || 'Untitled'} · ${e.items} item${e.items === 1 ? '' : 's'} · ${time(e.publishedAt)} · ${e.machineName || 'unknown PC'}`;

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
  const alive = useRef(true);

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

  return (
    <section class="load" aria-label="Episode version" data-testid="load">
      <p class="load-running" data-testid="load-running">
        <strong>Running:</strong>{' '}
        {loaded
          ? `version ${loaded.number}, ${loaded.name || 'untitled'}, published ${time(loaded.publishedAt)} by ${loaded.publishedBy} (week ${loaded.stamp.week})`
          : props.ownRundown
            ? `this PC's own rundown, ${props.ownRundown}`
            : 'nothing: no rundown yet'}
        {loaded && (
          <button
            type="button"
            onClick={() => {
              unload(store);
              setNote({ kind: 'ok', text: "Back to this PC's own rundown." });
            }}
          >
            Use this PC's rundown instead
          </button>
        )}
      </p>

      {!transport ? (
        <p class="note" data-testid="load-none">
          Versions come from a shared folder or the bridge. Choose a folder in the bar above, or
          open this page from the bridge.
        </p>
      ) : (
        <div class="load-pick">
          <label>
            Version{' '}
            <select
              data-testid="versions"
              value={pick ?? ''}
              onChange={(e) => setChosen(Number(e.currentTarget.value))}
            >
              {versions.length === 0 && <option value="">(none published)</option>}
              {versions.map((v) => (
                <option key={v.number} value={v.number}>
                  {describe(v)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={pick === null || busy}
            onClick={() => pick !== null && void run(pick)}
          >
            {pick !== null && loaded?.number === pick ? 'Load again' : 'Load'}
          </button>
          <button type="button" onClick={() => void refresh()}>
            Check for new versions
          </button>
        </div>
      )}

      {error && (
        <p class="banner warn" role="status" data-testid="load-error">
          Could not look for versions: {error}
        </p>
      )}
      {problems.length > 0 && (
        <p class="note" data-testid="load-problems">
          Skipped: {problems.join(' · ')}
        </p>
      )}

      {newer && !pending && (
        <div class="banner warn" role="status" data-testid="new-version">
          {loaded
            ? `A new version was published: ${describe(newer)}. Nothing has changed here yet.`
            : `${describe(newer)} is ready to load.`}{' '}
          <button type="button" disabled={busy} onClick={() => void run(newer.number)}>
            {loaded ? `Accept version ${newer.number}` : `Load version ${newer.number}`}
          </button>
          <span class="muted">
            {' '}
            What is on air is not touched.
            {fixes > 0 &&
              ` Quick fixes on this PC (${fixes}) are dropped, because they belong to the version they were made on.`}
          </span>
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
  );
}
