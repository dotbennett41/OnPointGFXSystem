import type { ControlLink, LayerName, ProgramState, TransportStatus } from '@extra-point/messaging';
import type { Sport } from '@extra-point/schema';
import { useEffect, useState } from 'preact/hooks';
import type { Controller } from './controller.ts';
import type { LoadedData } from './data.ts';
import { SPORT_LABEL, listGames, type GameRow } from './games.ts';

// The minimal control page: pick a game, take, update, clear, and see what is on air. It is the
// walking skeleton for the Live screen, so it favors plain and obvious over polished.

export interface AppProps {
  link: ControlLink;
  controller: Controller;
  data: LoadedData | null;
  dataError: string | null;
  /** 'bridge' or 'broadcast': how this page reaches the output. */
  transportKind: 'bridge' | 'broadcast';
  /** The query parameters the output pages need to reach the same place as this page. */
  sharedParams: URLSearchParams;
  now?: () => number;
}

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

/** Re-render when something outside Preact changes. */
function useChanges(subscribe: (cb: () => void) => () => void): void {
  const [, setCount] = useState(0);
  useEffect(() => subscribe(() => setCount((n) => n + 1)), [subscribe]);
}

export function outputUrl(
  mode: 'transparent' | 'green' | 'key',
  shared: URLSearchParams,
  page: string,
): string {
  const url = new URL('../output/', page);
  for (const name of ['bridge', 'token', 'channel', 'theme']) {
    const value = shared.get(name);
    if (value) url.searchParams.set(name, value);
  }
  url.searchParams.set('mode', mode);
  return url.href;
}

export function App(props: AppProps) {
  const { link, controller, data, dataError, transportKind } = props;
  const now = props.now ?? Date.now;
  useChanges(controller.subscribe);

  const [program, setProgram] = useState<ProgramState>(link.state());
  const [status, setStatus] = useState<TransportStatus>(link.status);
  const [outputSeen, setOutputSeen] = useState<number | null>(null);
  const [logs, setLogs] = useState<{ at: number; level: string; text: string }[]>([]);
  const [homeOnly, setHomeOnly] = useState(true);
  const [sportFilter, setSportFilter] = useState<Sport | null>(null);

  useEffect(() => {
    // The connection may have changed between rendering and subscribing.
    setStatus(link.status);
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (controller.handleKey(event)) event.preventDefault();
      // Esc in a text box leaves the box, so the next Esc can clear.
      else if (event.key === 'Escape' && event.target instanceof HTMLElement) event.target.blur();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [controller]);

  const state = controller.getState();
  const groups = data
    ? listGames(data.snapshot, data.season, {
        timezone: data.timezone,
        homeTeamOnly: homeOnly,
        sport: sportFilter,
      })
    : null;
  const ageDays = data
    ? Math.floor((now() - Date.parse(data.snapshot.meta.generatedAt)) / 86_400_000)
    : 0;

  return (
    <div class="page">
      <header class="bar">
        <h1>The Extra Point · Control</h1>
        <div class="pills">
          <span class={`pill ${status}`} data-testid="link-status">
            {transportKind === 'bridge' ? 'Bridge' : 'This browser'}: {STATUS_TEXT[status]}
          </span>
          <span class="pill" data-testid="output-seen">
            {outputSeen
              ? `Output seen ${new Date(outputSeen).toLocaleTimeString()}`
              : 'No output seen yet'}
          </span>
          {data && <span class="pill">Data: week {data.snapshot.meta.week}</span>}
        </div>
      </header>

      {dataError && (
        <p class="banner error" role="alert">
          {dataError} You can still clear and cut, but no game can be taken until data loads.
        </p>
      )}
      {data?.demo && (
        <p class="banner warn" role="status">
          Demo data. These games and scores are samples, not real results.
        </p>
      )}
      {data?.lastRun && !data.lastRun.ok && (
        <p class="banner warn" role="status">
          The last weekly pull failed: {data.lastRun.message} Showing the previous week.
        </p>
      )}
      {data && ageDays >= 8 && (
        <p class="banner warn" role="status">
          This data is {ageDays} days old. Check that the weekly pull is running.
        </p>
      )}

      <main class="columns">
        <section class="panel" aria-label="Build a graphic">
          <div class="tabs" role="tablist">
            {(['final', 'lower'] as const).map((tab) => (
              <button
                key={tab}
                role="tab"
                aria-selected={state.armed === tab}
                class={state.armed === tab ? 'tab on' : 'tab'}
                onClick={() => controller.set({ armed: tab })}
              >
                {tab === 'final' ? 'Final score' : 'Lower third: name'}
              </button>
            ))}
          </div>

          {state.armed === 'final' ? (
            <div role="tabpanel">
              <label class="check">
                <input
                  type="checkbox"
                  checked={homeOnly}
                  onChange={(e) => setHomeOnly(e.currentTarget.checked)}
                />{' '}
                Only WKU games
              </label>
              {groups && groups.sports.length > 1 && (
                <label class="field">
                  Sport
                  <select
                    value={sportFilter ?? ''}
                    onChange={(e) =>
                      setSportFilter((e.currentTarget.value || null) as Sport | null)
                    }
                  >
                    <option value="">All sports</option>
                    {groups.sports.map((sport) => (
                      <option key={sport} value={sport}>
                        {SPORT_LABEL[sport]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {groups && (
                <>
                  <GameList
                    title="Played"
                    rows={groups.played}
                    selected={state.gameId}
                    onPick={(id) => controller.set({ gameId: id })}
                  />
                  <GameList
                    title="Coming up"
                    rows={groups.upcoming}
                    selected={state.gameId}
                    onPick={(id) => controller.set({ gameId: id })}
                  />
                  {groups.skipped > 0 && (
                    <p class="note">
                      {groups.skipped} game(s) hidden because a team is missing from the season
                      data.
                    </p>
                  )}
                </>
              )}
              <label class="field">
                Headline (optional, up to two lines)
                <input
                  type="text"
                  value={state.headline}
                  placeholder="Leave empty for no headline"
                  onInput={(e) => controller.set({ headline: e.currentTarget.value })}
                />
              </label>
            </div>
          ) : (
            <div role="tabpanel">
              <label class="field">
                Name
                <input
                  type="text"
                  value={state.name}
                  onInput={(e) => controller.set({ name: e.currentTarget.value })}
                />
              </label>
              <label class="field">
                Title (optional)
                <input
                  type="text"
                  value={state.title}
                  placeholder="Play-by-play, Sideline reporter…"
                  onInput={(e) => controller.set({ title: e.currentTarget.value })}
                />
              </label>
            </div>
          )}

          <div class="actions">
            <button class="take" onClick={() => controller.take()}>
              Take <kbd>Enter</kbd>
            </button>
            <button onClick={() => controller.update()}>
              Update on air <kbd>U</kbd>
            </button>
          </div>
          <p
            class={`message ${state.message?.kind ?? ''}`}
            role="status"
            aria-live="polite"
            data-testid="message"
          >
            {state.message?.text ?? 'Pick what to show, then press Take.'}
          </p>
        </section>

        <section class="panel" aria-label="On air">
          <h2>On air</h2>
          <ul class="layers">
            {(['full', 'lower', 'bug'] as const).map((layer) => {
              const held = program.layers[layer];
              return (
                <li key={layer} data-testid={`layer-${layer}`}>
                  <span class="layer-name">{LAYER_NAMES[layer]}</span>
                  <span class="layer-what">{held ? `${held.template} (${held.id})` : '—'}</span>
                  <button disabled={!held} onClick={() => controller.clear(layer)}>
                    Clear
                  </button>
                </li>
              );
            })}
          </ul>
          <p class="hint">
            <kbd>Esc</kbd> clears the last thing taken. <kbd>Shift</kbd>+<kbd>Esc</kbd> cuts
            everything.
          </p>
          <button class="panic" onClick={() => controller.panic()}>
            PANIC: cut everything <kbd>Shift+Esc</kbd>
          </button>

          <h2>Output preview</h2>
          <div class="preview">
            <iframe
              title="Output preview"
              src={`${outputUrl('transparent', props.sharedParams, location.href)}&bg=checker`}
            />
          </div>

          <h2>Output addresses</h2>
          <OutputLinks shared={props.sharedParams} kind={transportKind} />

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
      </main>
    </div>
  );
}

function GameList(props: {
  title: string;
  rows: GameRow[];
  selected: string | null;
  onPick: (id: string) => void;
}) {
  if (props.rows.length === 0) return null;
  return (
    <fieldset class="games">
      <legend>{props.title}</legend>
      {props.rows.map(({ game, title, detail, sportLabel }) => (
        <label key={game.id} class={game.id === props.selected ? 'game on' : 'game'}>
          <input
            type="radio"
            name="game"
            checked={game.id === props.selected}
            onChange={() => props.onPick(game.id)}
          />
          <span class="game-title">{title}</span>
          <span class="game-detail">
            {sportLabel} · {detail}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function OutputLinks(props: { shared: URLSearchParams; kind: 'bridge' | 'broadcast' }) {
  const modes = [
    ['transparent', 'OBS browser source (transparent)'],
    ['green', 'Chroma green fallback'],
    ['key', 'Luma key (white on black)'],
  ] as const;
  return (
    <div class="links">
      {props.kind === 'broadcast' && (
        <p class="note">
          This page and the output talk inside one browser. For OBS, open this page from the bridge
          with <code>?bridge=auto</code>.
        </p>
      )}
      {modes.map(([mode, label]) => {
        const url = outputUrl(mode, props.shared, location.href);
        return (
          <label key={mode} class="field">
            {label}
            <input type="text" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
          </label>
        );
      })}
      <p class="note">In OBS: Browser source, 1920 by 1080, this address, no custom CSS.</p>
    </div>
  );
}
