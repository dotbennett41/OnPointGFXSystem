// A page that draws one template with one case, for the layout and screenshot tests and for a
// designer to look at. /packages/templates/preview/index.html?template=final-score&case=full
import {
  DEFAULT_THEME,
  MotionConfig,
  applyThemeConfig,
  createStage,
  loadTheme,
  resolveMotion,
  type Graphic,
  type OutputMode,
  type Stage,
} from '@extra-point/stage';
import '../../stage/src/stage.css';
import '../../stage/src/motion.css';
import { allCases } from '../src/cases.ts';
import { templates } from '../src/index.ts';

interface PreviewResult {
  done: boolean;
  logs: string[];
  error: string | null;
  /** The stage, for motion checks: take, clear and screenshot a frame in the middle of a move. */
  stage?: Stage;
  /** Mounts another case and returns the graphic, ready to take. */
  mountCase?: (template: string, caseId: string) => Graphic & { fit(): void };
}
declare global {
  interface Window {
    __preview: PreviewResult;
    /** Set by the smoke render before the page loads: draw this instead of a named edge case. */
    __smoke?: { id: string; template: string; data: unknown };
  }
}

const params = new URLSearchParams(location.search);
const result: PreviewResult = { done: false, logs: [], error: null };
window.__preview = result;

async function run(): Promise<void> {
  const wanted =
    window.__smoke ??
    allCases.find((c) => c.template === params.get('template') && c.id === params.get('case'));
  if (!wanted) throw new Error(`No case ${params.get('template')} / ${params.get('case')}`);
  const template = templates[wanted.template];
  if (!template) throw new Error(`No template ${wanted.template}`);

  const mode = (params.get('mode') ?? 'transparent') as OutputMode;
  document.body.dataset['mode'] = mode;
  const log = (level: string, message: string) => result.logs.push(`${level}: ${message}`);

  const theme = await loadTheme({ baseUrl: `/themes/${params.get('theme') ?? DEFAULT_THEME}/` });
  const stage = createStage(document.getElementById('host') as HTMLElement, { mode, onLog: log });
  applyThemeConfig(stage, theme, (level, message) => log(level, message));
  if (params.get('guide') === '1') stage.setSafeGuide(true);

  const token = (name: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const panel = token('--panel');
  const backdrop = token('--backdrop');
  // ?motion=tech-wipe plays that package instead of the theme's own, for motion checks.
  const motionParam = params.get('motion');
  if (motionParam) {
    stage.setMotion(
      resolveMotion(MotionConfig.parse({ package: motionParam }), (l, m) => log(l, m)),
    );
  }
  result.stage = stage;
  result.mountCase = (templateName, caseId) => {
    const found = allCases.find((c) => c.template === templateName && c.id === caseId);
    const other = templates[templateName];
    if (!found || !other) throw new Error(`No case ${templateName} / ${caseId}`);
    const data = (other.schema as { parse(v: unknown): never }).parse(found.data);
    const made = (
      other as unknown as {
        mount(
          d: unknown,
          c: { panel: string; backdrop: string; log: typeof log },
        ): { element: HTMLElement; fit(): void };
      }
    ).mount(data, { panel, backdrop, log });
    return { id: caseId, element: made.element, fit: () => made.fit() };
  };
  const parsed = (template.schema as { parse(v: unknown): never }).parse(wanted.data);
  const instance = (
    template as unknown as {
      mount(
        d: unknown,
        c: { panel: string; backdrop: string; log: typeof log },
      ): { element: HTMLElement; fit(): void };
    }
  ).mount(parsed, { panel, backdrop, log });

  stage.take(
    template.manifest.layer,
    { id: wanted.id, element: instance.element },
    { animate: false },
  );
  instance.fit();
  // Wait for images, so a screenshot never catches a logo half loaded.
  await Promise.all(
    [...instance.element.querySelectorAll('img')]
      .filter((img) => !img.hidden && img.getAttribute('src'))
      .map(
        (img) =>
          img.complete ||
          new Promise((resolve) => {
            // addEventListener, so the template's own onerror handler still runs.
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          }),
      ),
  );
  await document.fonts.ready;
}

run()
  .catch((error: Error) => {
    result.error = error.message;
  })
  .finally(() => {
    result.done = true;
  });
