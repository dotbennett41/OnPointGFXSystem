import { z } from 'zod';
import { Sport } from '@extra-point/schema';

// What every template provides. A template is a folder with manifest.json, template.html,
// template.css and a TypeScript file that fills the HTML from data. It never reads raw source
// data: the control app turns schema entities into the template's data shape first.

export const TemplateManifest = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** The number in the plan's template list. */
  number: z.number().int().positive(),
  name: z.string().min(1),
  layer: z.enum(['bug', 'lower', 'full']),
  boundTo: z.string().min(1),
  sports: z.union([z.literal('all'), z.array(Sport)]),
  /** Data fields the template cannot draw without. A graphic missing one is not taken to air. */
  required: z.array(z.string()),
  /** Data fields that may be null. The template has a defined fallback for each. */
  optional: z.array(z.string()),
  /** Text the producer may type in the Rundown edit panel. */
  editable: z.array(
    z.object({
      field: z.string(),
      label: z.string(),
      maxLines: z.number().int().positive(),
      /** The editor warns past this length, because the text will shrink or switch form. */
      softMaxChars: z.number().int().positive(),
    }),
  ),
  /** One line per optional field: what is drawn when it is missing. */
  fallbacks: z.array(z.string()),
});
export type TemplateManifest = z.infer<typeof TemplateManifest>;

export interface MountContext {
  /** The theme's panel color as hex, so team colors can be checked against it. */
  panel: string;
  /** The theme's backdrop color as hex: what a full-screen graphic's blocks sit on. */
  backdrop: string;
  /** Problems go here, never on screen. */
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
}

export interface TemplateInstance<D> {
  /** The root to hand to the stage. */
  readonly element: HTMLElement;
  /** Fit text to its boxes. Call once the element is on the page and fonts are loaded. */
  fit(): void;
  /** Redraw from new data in place. The stage plays the update transition around it. */
  update(data: D): void;
}

export interface Template<D> {
  manifest: TemplateManifest;
  /** Checks data from the control app. A graphic that fails is logged and not taken. */
  schema: z.ZodType<D>;
  mount(data: D, ctx: MountContext): TemplateInstance<D>;
}

/** A runtime-erased template, for the registry. */
export type AnyTemplate = Template<never>;
