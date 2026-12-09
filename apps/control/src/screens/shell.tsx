import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { AppProps } from '../app.tsx';
import showTemplateJson from '../../../../config/show-template.json' with { type: 'json' };
import { createDirector, liveBug, resolveLive } from '../live/index.ts';
import { applyAll } from '../overrides/index.ts';
import { liveSource } from '../load/index.ts';
import { chooseTransport, type EpisodeDir } from '../publish/index.ts';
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
import { SaveStatus, SettingsMenu, StateNotices } from './state-bar.tsx';

// The frame around the screens. One top bar: Edit and Live switch between building and running the
// show, the data chip opens Review, the gear holds this PC's settings, and the one Clear button
// (Shift+Esc) cuts everything off air from every screen, because a stuck graphic is not limited to
// the screen that took it. Every other key belongs to Live and only acts there.

/** 'rundown' is the Edit screen; 'review' is reached from the data chip. */
export type Screen = 'review' | 'rundown' | 'live';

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
  /** How often Live looks for a new published version (milliseconds). */
  pollMs?: number;
}

const showTemplate = ShowTemplate.parse(showTemplateJson);

/** "today", "1 day ago", "3 days ago": how old the data is, for the chip. */
/** The theme folder this page was opened with (?theme=), the same setting the output page reads. */
function themeName(): string {
  const name = new URLSearchParams(location.search).get('theme') ?? 'studio-gray';
  return /^[a-z0-9-]+$/.test(name) ? name : 'studio-gray';
}

export function ageText(generatedAt: number, now: number): string | null {
  if (!Number.isFinite(generatedAt)) return null;
  const days = Math.max(0, Math.floor((now - generatedAt) / 86_400_000));
  return days === 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
}
const defaultNewId = () => crypto.randomUUID().slice(0, 8);
const browserCache =
  typeof caches === 'undefined' ? null : (url: string) => caches.match(url).then(Boolean);

export function Shell(props: ShellProps) {
  const { link, data } = props;
  const [screen, setScreen] = useState<Screen>(props.initialScreen ?? 'live');
  // Where the Edit screen puts its show menu, sport and search: inside the top bar.
  const [barSlot, setBarSlot] = useState<HTMLElement | null>(null);
  // Edit puts Publish where the other screens have Clear.
  const [barRight, setBarRight] = useState<HTMLElement | null>(null);
  const confirm = props.confirm ?? ((m: string) => window.confirm(m));
  const newId = props.newId ?? defaultNewId;
  const { store } = props.connected;
  const doc = useStoreDoc(store);
  const editor = useMemo(() => createEditor(store, { newId }), [store]);
  // What every rundown item is built from: the data with edits on it.
  const buildEnv = (overrides: typeof doc.overrides): RundownEnv | null => {
    if (!data) return null;
    const applied = applyAll(data.season, data.snapshot, overrides, data.snapshot.meta.week);
    return {
      season: applied.season,
      snapshot: applied.snapshot,
      timezone: data.timezone,
      assetUrl: makeAssetUrl('../data/'),
      showLogo: `../themes/${themeName()}/assets/show-logo.svg`,
      sports: sportsFromConfig(),
    };
  };
  // The build room's view: this PC's overrides.
  const env = useMemo(() => buildEnv(doc.overrides), [data, doc.overrides]);
  // Live's view: this PC's overrides with the loaded episode's on top, so the show is drawn the way
  // the producer saw it.
  const liveEnv = useMemo(
    () => buildEnv([...doc.overrides, ...(doc.loaded?.overrides ?? [])]),
    [data, doc.overrides, doc.loaded],
  );

  // The rundown as Live plays it: the loaded episode, else this PC's own, each item resolved with
  // this PC's quick fixes on it. The director reads it through a ref, so a key press always acts on
  // the rundown as it is now.
  const source = useMemo(
    () => liveSource(doc).items,
    [doc.rundowns, doc.activeRundownId, doc.loaded],
  );
  const liveItems = useMemo(
    () => (liveEnv ? source.map((item) => resolveLive(item, liveEnv, doc.quickFixes)) : []),
    [liveEnv, source, doc.quickFixes],
  );
  const live = useRef({ items: liveItems, env: liveEnv });
  live.current = { items: liveItems, env: liveEnv };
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

  // Where episodes go and come from: the shared folder beside the state file, then the bridge.
  const transport = useMemo(
    () =>
      chooseTransport({
        dir: (props.connected.dir as unknown as EpisodeDir | undefined) ?? null,
        params: props.sharedParams,
        page: location,
      }),
    [props.connected.dir, props.sharedParams],
  );
  const stamp = data
    ? { week: data.snapshot.meta.week, seasonDataVersion: data.snapshot.meta.seasonDataVersion }
    : null;

  const onAir = () => Object.values(link.state().layers).some((layer) => layer !== null);
  const dataAge = data ? ageText(Date.parse(data.snapshot.meta.generatedAt), Date.now()) : null;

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
    <div class={`app ${screen === 'live' ? 'live-app' : ''}`}>
      <header class="topbar">
        <span class="brand">Extra Point</span>
        {/* Edit puts the show menu, the sport and the search here (it renders into this slot). */}
        {(screen === 'rundown' || screen === 'live') && <div class="bar-slot" ref={setBarSlot} />}
        <span class="grow" />
        <div class="dataline">
          <button
            type="button"
            class={screen === 'review' ? 'datalink current' : 'datalink'}
            data-testid="tab-data"
            aria-pressed={screen === 'review'}
            aria-label={`Data: ${data ? `week ${data.snapshot.meta.week}` : 'none'}${dataAge !== null ? `, ${dataAge}` : ''}. Check and fix the data`}
            title="Check and fix the data"
            onClick={() => go('review')}
          >
            {data ? `Week ${data.snapshot.meta.week}` : 'No data'}
            {dataAge !== null && ` · ${dataAge}`}
          </button>
          <button
            type="button"
            class="iconbtn"
            data-testid="refresh-data"
            aria-label="Reload the data"
            title="Reload the data"
            onClick={() => {
              if (onAir() && !confirm('Something is on air. Reload the data now?')) return;
              (props.reload ?? (() => location.reload()))();
            }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
              <g
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M21 12a9 9 0 11-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
              </g>
            </svg>
          </button>
        </div>
        <SaveStatus connected={props.connected} />
        <SettingsMenu connected={props.connected} deps={props.connectDeps} />
        <div class="switch" role="group" aria-label="Screen">
          <button
            type="button"
            class={screen === 'rundown' ? 'seg current' : 'seg'}
            data-testid="tab-edit"
            aria-pressed={screen === 'rundown'}
            onClick={() => go('rundown')}
          >
            Edit
          </button>
          <button
            type="button"
            class={screen === 'live' ? 'seg live current' : 'seg live'}
            data-testid="tab-live"
            aria-pressed={screen === 'live'}
            onClick={() => go('live')}
          >
            <span class="dot" aria-hidden="true" />
            Live
          </button>
        </div>
        {screen === 'rundown' ? (
          <div class="bar-right-slot" ref={setBarRight} />
        ) : (
          <button
            type="button"
            class="clear"
            data-testid="clear-all"
            aria-label="Clear: cut everything off air (Shift+Esc)"
            title="Cut everything off air (Shift+Esc)"
            onClick={() => director.panic()}
          >
            Clear
          </button>
        )}
      </header>
      <StateNotices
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
            onReview={() => go('review')}
            barSlot={barSlot}
            barRight={barRight}
            isCached={props.isCached === undefined ? browserCache : props.isCached}
            publish={{
              transport,
              whyNot:
                'Publishing needs a shared folder (OneDrive or a network drive), or the bridge. Choose a folder in the bar above, or open this page from the bridge.',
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
          rundownItems={source}
          data={data}
          dataError={props.dataError}
          store={store}
          transportKind={props.transportKind}
          sharedParams={props.sharedParams}
          previewSrc={outputStaticUrl(location.href)}
          newId={newId}
          transport={transport}
          here={stamp ?? { week: 'none', seasonDataVersion: 'none' }}
          ownRundown={doc.rundowns.find((r) => r.id === doc.activeRundownId)?.name ?? null}
          barSlot={barSlot}
          {...(props.pollMs ? { pollMs: props.pollMs } : {})}
          {...(props.now ? { now: props.now } : {})}
        />
      )}
    </div>
  );
}
