import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppProps } from '../app.tsx';
import showTemplateJson from '../../../../config/show-template.json' with { type: 'json' };
import { createDirector, liveBug, resolveLive } from '../live/index.ts';
import { applyAll } from '../overrides/index.ts';
import { folderTransport, type EpisodeDir } from '../publish/index.ts';
import { createEditor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { makeAssetUrl } from '../overrides/index.ts';
import { sportsFromConfig } from '../rundown/sports.ts';
import { ShowTemplate } from '../rundown/show-template.ts';
import type { ConnectDeps, Connected } from '../state/index.ts';
import type { ReviewReports } from '../review/reports.ts';
import { actionsUrl } from './download.ts';
import { useChanges, useStoreDoc } from './hooks.ts';
import { LiveScreen } from './live.tsx';
import { ReviewScreen } from './review.tsx';
import { RundownScreen } from './rundown.tsx';
import { outputStaticUrl } from './thumb.tsx';
import { StateBar } from './state-bar.tsx';

// The frame around the three screens: Review, Rundown, Live. Nav is big and plain. Panic clear
// (Shift+Esc) works on every screen, because a stuck graphic is not limited to the screen that
// took it. Every other key belongs to Live and only acts there.

export type Screen = 'review' | 'rundown' | 'live';
const SCREENS: { id: Screen; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'rundown', label: 'Rundown' },
  { id: 'live', label: 'Live' },
];

export interface ShellProps extends Omit<AppProps, 'controller'> {
  connected: Connected;
  connectDeps: ConnectDeps;
  reports: ReviewReports | null;
  onConnected: (next: Connected) => void;
  /** Reload the page to load the newest data. */
  reload?: () => void;
  confirm?: (message: string) => boolean;
  initialScreen?: Screen;
  page?: { hostname: string; pathname: string };
  newId?: () => string;
  isCached?: ((url: string) => Promise<boolean>) | null;
}

const showTemplate = ShowTemplate.parse(showTemplateJson);
const defaultNewId = () => crypto.randomUUID().slice(0, 8);
const browserCache =
  typeof caches === 'undefined' ? null : (url: string) => caches.match(url).then(Boolean);

export function Shell(props: ShellProps) {
  const { link, data } = props;
  const [screen, setScreen] = useState<Screen>(props.initialScreen ?? 'live');
  const confirm = props.confirm ?? ((m: string) => window.confirm(m));
  const newId = props.newId ?? defaultNewId;
  const { store } = props.connected;
  const doc = useStoreDoc(store);
  const editor = useMemo(() => createEditor(store, { newId }), [store]);
  // What every rundown item is built from: the data with this week's and permanent edits on it.
  const env = useMemo<RundownEnv | null>(() => {
    if (!data) return null;
    const applied = applyAll(data.season, data.snapshot, doc.overrides, data.snapshot.meta.week);
    return {
      season: applied.season,
      snapshot: applied.snapshot,
      timezone: data.timezone,
      assetUrl: makeAssetUrl('../data/'),
      showLogo: '../themes/studio-gray/assets/show-logo.svg',
      sports: sportsFromConfig(),
    };
  }, [data, doc.overrides]);

  // The rundown as Live plays it: each item resolved, with this PC's quick fixes on it. The director
  // reads it through a ref, so a key press always acts on the rundown as it is now.
  const liveItems = useMemo(
    () => (env ? editor.items().map((item) => resolveLive(item, env, doc.quickFixes)) : []),
    [env, editor, doc.rundowns, doc.activeRundownId, doc.quickFixes],
  );
  const live = useRef({ items: liveItems, env });
  live.current = { items: liveItems, env };
  const director = useMemo(
    () =>
      createDirector({
        link,
        items: () => live.current.items,
        bug: () => liveBug(live.current.items, live.current.env),
      }),
    [link],
  );
  useChanges(director.subscribe);

  // Where Publish puts episodes: beside the state file, in the shared folder.
  const transport = useMemo(
    () =>
      props.connected.dir ? folderTransport(props.connected.dir as unknown as EpisodeDir) : null,
    [props.connected.dir],
  );

  const onAir = () => Object.values(link.state().layers).some((layer) => layer !== null);

  const go = (next: Screen) => {
    if (next === screen) return;
    if (
      screen === 'live' &&
      onAir() &&
      !confirm(
        'Something is on air. Leave the Live screen? The keys will stop working until you come back.',
      )
    )
      return;
    setScreen(next);
  };

  // Closing the tab with a change not yet written (or a save that failed) loses work, so the
  // browser is asked to confirm first. A normal save takes a few milliseconds and never triggers it.
  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => {
      const status = store.status();
      if (status.dirty || status.error) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    addEventListener('beforeunload', onUnload);
    return () => removeEventListener('beforeunload', onUnload);
  }, [store]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Live's own handler takes Shift+Esc there. Everywhere else it is handled here.
      if (screen !== 'live' && event.key === 'Escape' && event.shiftKey) {
        director.panic();
        event.preventDefault();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [screen, director]);

  return (
    <>
      <nav class="nav" aria-label="Screens">
        {SCREENS.map((s) => (
          <button
            type="button"
            key={s.id}
            class={screen === s.id ? 'tab current' : 'tab'}
            aria-current={screen === s.id ? 'page' : undefined}
            onClick={() => go(s.id)}
          >
            {s.label}
          </button>
        ))}
        <button type="button" class="panic" onClick={() => director.panic()}>
          Panic clear
        </button>
      </nav>
      <StateBar
        connected={props.connected}
        deps={props.connectDeps}
        onConnected={props.onConnected}
      />
      {screen === 'review' &&
        (data ? (
          <ReviewScreen
            data={data}
            store={props.connected.store}
            reports={props.reports}
            actionsUrl={actionsUrl(props.page ?? location, 'weekly.yml')}
            onAir={onAir()}
            onRefresh={() => {
              if (onAir() && !confirm('Something is on air. Reload the data now?')) return;
              (props.reload ?? (() => location.reload()))();
            }}
          />
        ) : (
          <p class="banner error" role="alert">
            {props.dataError ?? 'No data is loaded.'}
          </p>
        ))}
      {screen === 'rundown' &&
        (data && env ? (
          <RundownScreen
            data={data}
            store={store}
            editor={editor}
            env={env}
            showTemplate={showTemplate}
            thumbSrc={outputStaticUrl(location.href)}
            newId={newId}
            isCached={props.isCached === undefined ? browserCache : props.isCached}
            publish={{
              transport,
              whyNot:
                'Publishing needs a shared folder (OneDrive or a network drive). Choose one in the bar above.',
              stamp: {
                week: data.snapshot.meta.week,
                seasonDataVersion: data.snapshot.meta.seasonDataVersion,
              },
              confirm,
            }}
          />
        ) : (
          <p class="banner error" role="alert">
            {props.dataError ?? 'No data is loaded.'}
          </p>
        ))}
      {screen === 'live' && (
        <LiveScreen
          link={link}
          director={director}
          items={liveItems}
          rundownItems={editor.items()}
          data={data}
          dataError={props.dataError}
          store={store}
          transportKind={props.transportKind}
          sharedParams={props.sharedParams}
          previewSrc={outputStaticUrl(location.href)}
          newId={newId}
          {...(props.now ? { now: props.now } : {})}
        />
      )}
    </>
  );
}
