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
      setResult({
        kind: 'ok',
        text: `Published version ${done.episode.number} (${n} item${n === 1 ? '' : 's'}) to ${transport.label}.${
          done.unreadable > 0 ? ` ${done.unreadable} unreadable item(s) were left out.` : ''
        }`,
      });
    } catch (error) {
      setResult({
        kind: 'error',
        text: `Not published: ${error instanceof Error ? error.message : String(error)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="publish" data-testid="publish">
      <button
        type="button"
        class="take"
        disabled={!transport || empty || busy}
        onClick={() => void publish()}
      >
        {busy ? 'Publishing…' : 'Publish for the control room'}
      </button>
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
  );
}
