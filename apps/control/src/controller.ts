import type { ControlLink, Graphic, LayerName } from '@extra-point/messaging';
import {
  FinalScoreData,
  LowerThirdNameData,
  finalScoreFromGame,
} from '@extra-point/templates/src/data.ts';
import type { LoadedData } from './data.ts';

// What the producer's buttons and keys do. No framework in here, so it is tested directly and the
// page is a thin layer that shows this state.

export type Armed = 'final' | 'lower';

export interface ControllerState {
  /** Which graphic Enter and U act on. */
  armed: Armed;
  gameId: string | null;
  headline: string;
  name: string;
  title: string;
  /** The layer of the most recent take. Esc clears this one. */
  lastLayer: LayerName | null;
  /** The last thing the producer should know: what was taken, or why it was not. */
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export interface Controller {
  getState(): ControllerState;
  subscribe(listener: () => void): () => void;
  set(
    change: Partial<Pick<ControllerState, 'armed' | 'gameId' | 'headline' | 'name' | 'title'>>,
  ): void;
  take(): boolean;
  update(): boolean;
  clear(layer: LayerName): void;
  panic(): void;
  /** Returns true when the key was used, so the page can stop the browser acting on it. */
  handleKey(event: KeyLike): boolean;
  /** The graphic the armed item would put on air now, or the reason there is none. */
  build(): { graphic: Graphic; layer: LayerName } | { error: string };
}

export interface KeyLike {
  key: string;
  shiftKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  target: unknown;
}

/** Typing in a field must never take or clear anything. */
function isTyping(target: unknown): boolean {
  const el = target as { tagName?: string; isContentEditable?: boolean } | null;
  const tag = el?.tagName?.toUpperCase();
  return (
    tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el?.isContentEditable === true
  );
}

/**
 * `data` may be null when it failed to load. Clear and panic still work then, which matters if
 * the page restarts while something is on air.
 */
export function createController(link: ControlLink, data: LoadedData | null): Controller {
  let state: ControllerState = {
    armed: 'final',
    gameId: null,
    headline: '',
    name: '',
    title: '',
    lastLayer: null,
    message: null,
  };
  const listeners = new Set<() => void>();
  const change = (next: Partial<ControllerState>) => {
    state = { ...state, ...next };
    for (const l of [...listeners]) l();
  };
  const ok = (text: string) => change({ message: { kind: 'ok', text } });
  const fail = (text: string) => change({ message: { kind: 'error', text } });

  // Logos are sent as paths from the page, which both pages resolve the same way.
  const assetUrl = (path: string) => `../data/${path}`;

  function build(): { graphic: Graphic; layer: LayerName } | { error: string } {
    if (state.armed === 'final') {
      if (!data) return { error: 'No data is loaded, so no game can be taken.' };
      const game = state.gameId ? data.snapshot.games[state.gameId] : undefined;
      if (!game) return { error: 'Pick a game first.' };
      try {
        const built = finalScoreFromGame({
          game,
          teams: data.season.teams,
          records: data.snapshot.records,
          headline: state.headline,
          featuredTeamId: data.snapshot.meta.homeTeamId,
          timezone: data.timezone,
          assetUrl,
        });
        // The output checks this too. Checking here means a bad take is refused before it is sent.
        const checked = FinalScoreData.safeParse(built);
        if (!checked.success)
          return { error: 'That game cannot be drawn: its data is incomplete.' };
        return {
          layer: 'full',
          graphic: { id: `final-score:${game.id}`, template: 'final-score', data: checked.data },
        };
      } catch (error) {
        return { error: (error as Error).message };
      }
    }
    const parsed = LowerThirdNameData.safeParse({ name: state.name, title: state.title });
    if (!parsed.success) return { error: 'Type a name first.' };
    return {
      layer: 'lower',
      graphic: { id: 'lower-third-name', template: 'lower-third-name', data: parsed.data },
    };
  }

  const describe = (g: Graphic) =>
    g.template === 'final-score'
      ? `Final score${state.headline.trim() ? ` with headline “${state.headline.trim()}”` : ''}`
      : `Lower third for ${(g.data as { name: string }).name}`;

  function send(action: 'take' | 'update'): boolean {
    const built = build();
    if ('error' in built) {
      fail(built.error);
      return false;
    }
    const { graphic, layer } = built;
    let sent: boolean;
    if (action === 'take') {
      sent = link.take(layer, graphic);
    } else {
      const onAir = link.state().layers[layer];
      if (!onAir || onAir.id !== graphic.id) {
        fail('Nothing to update: this graphic is not on air. Press Enter to take it.');
        return false;
      }
      sent = link.update(layer, graphic.id, graphic.data);
    }
    if (!sent) {
      fail('Not sent: the output is not connected. Check the bridge.');
      return false;
    }
    if (action === 'take') change({ lastLayer: layer });
    ok(`${action === 'take' ? 'Taken' : 'Updated'}: ${describe(graphic)}`);
    return true;
  }

  const api: Controller = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set: (next) => change(next),
    take: () => send('take'),
    update: () => send('update'),
    clear(layer) {
      if (!link.clear(layer)) return fail('Not sent: the output is not connected.');
      if (state.lastLayer === layer) change({ lastLayer: null });
      ok(`Cleared the ${layer === 'full' ? 'full-screen' : layer} layer`);
    },
    panic() {
      if (!link.panic()) return fail('Not sent: the output is not connected.');
      change({ lastLayer: null });
      ok('Panic: everything cut');
    },
    build,
    handleKey(event) {
      if (event.ctrlKey || event.metaKey || event.altKey) return false;
      // Esc is allowed while typing, so it can never be trapped behind a text box. The page
      // blurs the field. Everything else is ignored in a field.
      const typing = isTyping(event.target);
      if (event.key === 'Escape') {
        if (event.shiftKey) {
          api.panic();
          return true;
        }
        if (typing) return false;
        if (state.lastLayer) api.clear(state.lastLayer);
        else fail('Nothing to clear: nothing has been taken yet.');
        return true;
      }
      if (typing || event.repeat) return false;
      if (event.key === 'Enter') {
        api.take();
        return true;
      }
      if (event.key === 'u' || event.key === 'U') {
        api.update();
        return true;
      }
      return false;
    },
  };
  return api;
}
