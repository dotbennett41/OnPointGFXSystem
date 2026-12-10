import {
  createOutputLink,
  type Graphic,
  type LayerName,
  type OutputLink,
  type Transport,
} from '@extra-point/messaging';
import {
  applyThemeConfig,
  createStage,
  type OutputMode,
  type Stage,
  type ThemeConfig,
} from '@extra-point/stage';
import type { AnyTemplate, MountContext, TemplateInstance } from '@extra-point/templates';

// The output page's brain: turns messages from the control app into graphics on the stage.
// main.ts supplies the page, the transport and the theme. Tests supply fakes.

export interface OutputAppOptions {
  host: HTMLElement;
  transport: Transport;
  templates: Readonly<Record<string, AnyTemplate>>;
  mode?: OutputMode;
  theme?: ThemeConfig;
  /** The theme colors a template checks team colors against. Read when a template is mounted. */
  readTokens?: () => { panel: string; backdrop: string };
  retryMs?: number;
}

export interface OutputApp {
  stage: Stage;
  link: OutputLink;
  dispose(): void;
}

/** What is on a layer: enough to update it in place later. */
interface Held {
  id: string;
  template: AnyTemplate;
  instance: TemplateInstance<never>;
}

const cssToken = (name: string): string =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export function startOutput(options: OutputAppOptions): OutputApp {
  const readTokens =
    options.readTokens ??
    (() => ({ panel: cssToken('--panel'), backdrop: cssToken('--backdrop') }));
  let link: OutputLink | null = null;
  // Problems go to the control app's log panel, never onto the screen.
  const log: MountContext['log'] = (level, message) => link?.log(level, message);

  const stage = createStage(options.host, { mode: options.mode ?? 'transparent', onLog: log });
  if (options.theme) applyThemeConfig(stage, options.theme, log);
  const held = new Map<LayerName, Held>();

  function templateFor(name: string, layer: LayerName): AnyTemplate {
    const template = options.templates[name];
    if (!template) throw new Error(`Unknown template "${name}"`);
    if (template.manifest.layer !== layer) {
      throw new Error(
        `Template "${name}" belongs on the ${template.manifest.layer} layer, not ${layer}`,
      );
    }
    return template;
  }

  function parse(template: AnyTemplate, data: unknown): never {
    const result = template.schema.safeParse(data);
    if (!result.success) {
      const why = result.error.message.slice(0, 240);
      throw new Error(`Data for "${template.manifest.id}" is not valid: ${why}`);
    }
    return result.data;
  }

  // A handler that throws is reported to the control app by the output link and leaves the stage
  // as it was, so every check here happens before anything on screen changes.
  link = createOutputLink({
    transport: options.transport,
    retryMs: options.retryMs,
    handlers: {
      take(layer: LayerName, graphic: Graphic, { animate }) {
        const template = templateFor(graphic.template, layer);
        const instance = template.mount(parse(template, graphic.data), { ...readTokens(), log });
        stage.take(
          layer,
          {
            id: graphic.id,
            element: instance.element,
            template: graphic.template,
            ...(graphic.motion ? { motion: graphic.motion } : {}),
          },
          { animate },
        );
        // Fitting measures the laid-out element, so it waits until the stage has added it.
        instance.fit();
        held.set(layer, { id: graphic.id, template, instance });
        // Taking a full-screen graphic clears the lower layer, as the stage does.
        if (layer === 'full') held.delete('lower');
      },
      update(layer, id, data) {
        const current = held.get(layer);
        if (!current || current.id !== id) {
          throw new Error(`Cannot update ${id}: it is not on the ${layer} layer`);
        }
        const next = parse(current.template, data);
        stage.update(layer, id, () => current.instance.update(next));
      },
      clear(layer) {
        stage.clear(layer);
        held.delete(layer);
      },
      panic() {
        stage.panic();
        held.clear();
      },
    },
  });

  return { stage, link, dispose: () => link?.dispose() };
}
