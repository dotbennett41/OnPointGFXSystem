import { useEffect, useState } from 'preact/hooks';
import { App, type AppProps } from '../app.tsx';
import type { ConnectDeps, Connected } from '../state/index.ts';
import type { ReviewReports } from '../review/reports.ts';
import { actionsUrl } from './download.ts';
import { useChanges } from './hooks.ts';
import { ReviewScreen } from './review.tsx';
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

export interface ShellProps extends AppProps {
  connected: Connected;
  connectDeps: ConnectDeps;
  reports: ReviewReports | null;
  onConnected: (next: Connected) => void;
  /** Reload the page to load the newest data. */
  reload?: () => void;
  confirm?: (message: string) => boolean;
  initialScreen?: Screen;
  page?: { hostname: string; pathname: string };
}

export function Shell(props: ShellProps) {
  const { link, controller, data } = props;
  const [screen, setScreen] = useState<Screen>(props.initialScreen ?? 'live');
  useChanges(controller.subscribe);
  const confirm = props.confirm ?? ((m: string) => window.confirm(m));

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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Live's own handler takes Shift+Esc there. Everywhere else it is handled here.
      if (screen !== 'live' && event.key === 'Escape' && event.shiftKey) {
        controller.panic();
        event.preventDefault();
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [screen, controller]);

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
        <button type="button" class="panic" onClick={() => controller.panic()}>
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
      {screen === 'rundown' && (
        <section data-testid="rundown">
          <h2>Rundown</h2>
          <p class="muted">The rundown screen is the next piece to be built.</p>
        </section>
      )}
      {screen === 'live' && <App {...props} />}
    </>
  );
}
