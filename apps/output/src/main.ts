import {
  connectFromParams,
  createControlLink,
  createMemoryHub,
  type Graphic,
  type LayerName,
} from '@extra-point/messaging';
import {
  DEFAULT_THEME,
  defaultThemeConfig,
  loadTheme,
  resolveMotion,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type OutputMode,
  type Stage,
  type ThemeConfig,
} from '@extra-point/stage';
import '../../../packages/stage/src/stage.css';
import '../../../packages/stage/src/motion.css';
import { templates } from '@extra-point/templates';
import { registerOffline } from '../../shared/offline.ts';
import './page.css';
import { startOutput } from './output-app.ts';
import { playMotion, type PlayRequest } from './play.ts';
import { measureSlots } from './slot-rects.ts';

// The page OBS shows as a browser source, and the page a projector or a preview frame shows.
//
//   ?mode=transparent|green|key   what is behind the graphics (default transparent)
//   ?bridge=auto&token=SECRET     talk to the bridge that served this page (see messaging connect)
//   ?theme=studio-gray            which theme folder to load (default: extra-point, the show's own)
//   ?bg=checker                   a checkerboard behind a transparent output, for looking at it
//   ?guide=1                      the title-safe outline, for previews only
//   ?static=1                     no connection: the page that embeds this one posts a graphic to
//                                 show, for a thumbnail or the Live preview (see startStatic)

const params = new URLSearchParams(location.search);
const MODES: readonly OutputMode[] = ['transparent', 'green', 'key'];
const asked = params.get('mode');
const mode: OutputMode = MODES.find((m) => m === asked) ?? 'transparent';
document.body.dataset['mode'] = mode;
if (params.get('bg') === 'checker') document.body.dataset['bg'] = 'checker';

const host = document.getElementById('host') as HTMLElement;
const problems: string[] = [];

/** Scale the 1920 by 1080 stage to the window. At exactly that size nothing is scaled. */
function scaleToWindow(stage: Stage): void {
  const byWidth = innerWidth / STAGE_WIDTH;
  const byHeight = innerHeight / STAGE_HEIGHT;
  // A frame a pixel off 16:9 would show a sliver of background at one edge. Within one percent,
  // fill the frame and lose that sliver, which is far inside the title-safe margin.
  const nearlyEqual = Math.abs(byWidth - byHeight) / Math.max(byWidth, byHeight) < 0.01;
  const scale = nearlyEqual ? Math.max(byWidth, byHeight) : Math.min(byWidth, byHeight);
  stage.root.style.transformOrigin = 'top left';
  stage.root.style.transform = Math.abs(scale - 1) < 0.001 ? '' : `scale(${scale})`;
}

/**
 * A page that draws one graphic when its parent asks, and nothing else. It is how the rundown draws
 * a thumbnail and the Live screen draws Preview: the same output page, the same templates, no
 * connection. The parent posts `{ xp: 'show', layer, graphic }` or `{ xp: 'clear' }`, and this page
 * says `{ xp: 'ready' }` once it can hear. The graphic appears at once, with no entrance. After a
 * graphic is drawn this page also says `{ xp: 'slots', slots }`: where each clickable piece is, as
 * fractions of the frame, so the parent can lay buttons over them (the frame itself takes no clicks).
 * `{ xp: 'play', id, layer, graphic, before, after }` runs the graphic's way in and out with the real
 * motion, then says `{ xp: 'played', id }` and leaves the graphic up. Any newer message ends it early.
 * `ready` also carries the theme's motion, so the parent can say what Auto will do.
 */
function startStatic(theme: ThemeConfig): void {
  let current: { dispose(): void; guide(on: boolean): void } | null = null;
  // The title-safe outline, for the Live preview only: `{ xp: 'guide', on }` from the parent.
  let guide = false;
  let measuring = 0;
  let playing: { id: unknown } | null = null;
  const reportSlots = () =>
    parent.postMessage(
      { xp: 'slots', slots: measureSlots(host, { width: innerWidth, height: innerHeight }) },
      location.origin,
    );
  // Layout settles after the first paint (fonts, fitted text, images), so measure a few times.
  const reportSoon = () => {
    clearTimeout(measuring);
    reportSlots();
    requestAnimationFrame(reportSlots);
    void document.fonts?.ready.then(reportSlots);
    measuring = window.setTimeout(reportSlots, 350);
  };
  const clear = () => {
    current?.dispose();
    current = null;
    host.replaceChildren();
    clearTimeout(measuring);
    parent.postMessage({ xp: 'slots', slots: [] }, location.origin);
  };
  /** Starts a private output in this frame. `first` is up from the start, without animating. */
  const open = (layer: LayerName, first: Graphic | null) => {
    clear();
    const hub = createMemoryHub();
    const control = createControlLink({ transport: hub.connect() });
    // Taken before the output exists, so the output finds it when it asks what is on air and
    // draws it without animating.
    if (first) control.take(layer, first);
    const app = startOutput({ host, transport: hub.connect(), templates, mode, theme });
    scaleToWindow(app.stage);
    const onResize = () => {
      scaleToWindow(app.stage);
      if (!playing) reportSoon();
    };
    addEventListener('resize', onResize);
    app.stage.setSafeGuide(guide);
    current = {
      guide: (on) => app.stage.setSafeGuide(on),
      dispose() {
        removeEventListener('resize', onResize);
        app.dispose();
        control.dispose();
      },
    };
    return control;
  };
  const show = (layer: LayerName, graphic: Graphic) => {
    open(layer, graphic);
    reportSoon();
  };
  const endPlay = () => {
    if (!playing) return;
    const { id } = playing;
    playing = null;
    parent.postMessage({ xp: 'played', id }, location.origin);
  };
  const play = async (id: unknown, request: PlayRequest) => {
    const run = { id };
    playing = run;
    const control = open(request.layer, request.before);
    await playMotion(control, host, request, () => playing !== run);
    if (playing !== run) return;
    show(request.layer, request.graphic);
    endPlay();
  };
  addEventListener('message', (event: MessageEvent) => {
    if (event.origin !== location.origin || event.source !== parent) return;
    const message = event.data as {
      xp?: string;
      layer?: LayerName;
      graphic?: Graphic;
      on?: boolean;
      id?: unknown;
      before?: Graphic | null;
      after?: Graphic | null;
    } | null;
    if (message?.xp === 'show' || message?.xp === 'clear' || message?.xp === 'play') endPlay();
    if (message?.xp === 'play' && message.layer && message.graphic)
      void play(message.id, {
        layer: message.layer,
        graphic: message.graphic,
        before: message.before ?? null,
        after: message.after ?? null,
      });
    else if (message?.xp === 'show' && message.layer && message.graphic)
      show(message.layer, message.graphic);
    else if (message?.xp === 'clear') clear();
    else if (message?.xp === 'guide') {
      guide = message.on === true;
      current?.guide(guide);
    }
  });
  document.body.dataset['ready'] = 'static';
  parent.postMessage({ xp: 'ready', motion: resolveMotion(theme.motion) }, location.origin);
}

async function start(): Promise<void> {
  let theme: ThemeConfig = defaultThemeConfig;
  const name = params.get('theme') ?? DEFAULT_THEME;
  try {
    theme = await loadTheme({ baseUrl: new URL(`../themes/${name}/`, location.href).href });
  } catch (error) {
    // A broken theme must not keep the output off air. Log it and carry on with defaults.
    problems.push(`Theme "${name}" did not load: ${(error as Error).message}`);
  }

  if (params.get('static') === '1') {
    startStatic(theme);
    return;
  }

  const { transport, kind } = connectFromParams(params, 'output', location);
  const app = startOutput({ host, transport, templates, mode, theme });
  if (params.get('guide') === '1') app.stage.setSafeGuide(true);
  for (const message of problems) app.link.log('warn', message);

  scaleToWindow(app.stage);
  addEventListener('resize', () => scaleToWindow(app.stage));
  document.body.dataset['ready'] = kind;
  // For tests and for a person looking at the console in a browser source's interact window.
  (window as unknown as { __output: unknown }).__output = app;
}

start().catch((error: Error) => {
  // Nothing is drawn for an error: a blank transparent page is the safe failure on air.
  console.error('Output page failed to start', error);
  document.body.dataset['ready'] = 'failed';
});
registerOffline();
