import { connectFromParams } from '@extra-point/messaging';
import {
  defaultThemeConfig,
  loadTheme,
  STAGE_HEIGHT,
  STAGE_WIDTH,
  type OutputMode,
  type Stage,
  type ThemeConfig,
} from '@extra-point/stage';
import '../../../packages/stage/src/stage.css';
import { templates } from '@extra-point/templates';
import { registerOffline } from '../../shared/offline.ts';
import './page.css';
import { startOutput } from './output-app.ts';

// The page OBS shows as a browser source, and the page a projector or a preview frame shows.
//
//   ?mode=transparent|green|key   what is behind the graphics (default transparent)
//   ?bridge=auto&token=SECRET     talk to the bridge that served this page (see messaging connect)
//   ?theme=studio-gray            which theme folder to load
//   ?bg=checker                   a checkerboard behind a transparent output, for looking at it
//   ?guide=1                      the title-safe outline, for previews only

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

async function start(): Promise<void> {
  let theme: ThemeConfig = defaultThemeConfig;
  const name = params.get('theme') ?? 'studio-gray';
  try {
    theme = await loadTheme({ baseUrl: new URL(`../themes/${name}/`, location.href).href });
  } catch (error) {
    // A broken theme must not keep the output off air. Log it and carry on with defaults.
    problems.push(`Theme "${name}" did not load: ${(error as Error).message}`);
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
