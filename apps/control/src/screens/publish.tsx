import { useState } from 'preact/hooks';
import {
  currentContent,
  publishEpisode,
  publishStatus,
  type EpisodeStamp,
  type EpisodeTransport,
} from '../publish/index.ts';
import type { Store } from '../state/index.ts';
import { useStoreDoc } from './hooks.ts';

// The Publish button, in the build room: what it will write, where, the last version this PC
// published and whether the rundown has moved on since.

export interface PublishPanelProps {
  store: Store;
  /** Null when there is nowhere to put an episode; `whyNot` says what to do about it. */
  transport: EpisodeTransport | null;
  whyNot: string;
  stamp: EpisodeStamp;
  /** Items that would not go to air, so the producer is asked before publishing them. */
  blocked: number;
  confirm?: (message: string) => boolean;
  now?: () => Date;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });

export function PublishPanel(props: PublishPanelProps) {
  const { store, transport, stamp } = props;
  const doc = useStoreDoc(store);
  const [busy, setBusy] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [result, setResult] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const confirm = props.confirm ?? ((m: string) => window.confirm(m));
  const current = currentContent(doc, stamp);
  const status = publishStatus(doc, current?.content ?? null);
  const empty = !current || current.content.rundown.items.length === 0;

  const publish = async () => {
    if (!transport || busy) return;
    if (
      props.blocked > 0 &&
      !confirm(
        `${props.blocked} item${props.blocked === 1 ? ' is' : 's are'} blocked and cannot go to air. Publish anyway?`,
      )
    )
      return;
    setBusy(true);
    try {
      const done = await publishEpisode({
        store,
        transport,
        stamp,
        ...(props.now ? { now: props.now } : {}),
      });
      const n = done.episode.rundown.items.length;
      setInfoOpen(true);
      setResult({
        kind: 'ok',
        text: `Published version ${done.episode.number} (${n} item${n === 1 ? '' : 's'}) to ${done.label}.${
          done.unreadable > 0 ? ` ${done.unreadable} unreadable item(s) were left out.` : ''
        }`,
      });
    } catch (error) {
      setInfoOpen(true);
      setResult({
        kind: 'error',
        text: `Not published: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  // The button sits in the top bar where Clear is on the other screens. What it says (last version,
  // where it goes, what just happened) is in the small menu beside it, which opens by itself after a
  // publish so the result is never missed.
  const attention = !empty && (status.kind === 'never' || status.kind === 'changed');
  return (
    <div class="publish" data-testid="publish">
      <button
        type="button"
        class={`take publish-btn${attention ? ' attention' : ''}`}
        aria-label="Publish for the control room"
        disabled={!transport || empty || busy}
        onClick={() => void publish()}
      >
        {busy ? 'Publishing…' : 'Publish'}
        {attention && <span class="dot" aria-hidden="true" />}
      </button>
      <details
        class="menu publish-info"
        open={infoOpen}
        onToggle={(e) => setInfoOpen((e.currentTarget as HTMLDetailsElement).open)}
      >
        <summary
          aria-label="About publishing: last version and where it goes"
          title="About publishing"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M6 9l6 6 6-6"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </summary>
        <div class="menu-body">
          <span class="publish-status" data-testid="publish-status">
            {status.kind === 'never' && 'Nothing published from this PC yet.'}
            {status.kind === 'other' &&
              `Last published: version ${status.number}, ${time(status.at)}, from a different rundown.`}
            {status.kind === 'current' &&
              `Last published: version ${status.number}, ${time(status.at)}. Nothing has changed since.`}
            {status.kind === 'changed' && (
              <>
                Last published: version {status.number}, {time(status.at)}.{' '}
                <strong class="changed">Changed since.</strong>
              </>
            )}
          </span>
          <span class="muted" data-testid="publish-where">
            {transport ? `To: ${transport.label}` : props.whyNot}
          </span>
          {result && (
            <p class={`message ${result.kind}`} role="status" data-testid="publish-result">
              {result.text}
            </p>
          )}
        </div>
      </details>
    </div>
  );
}
