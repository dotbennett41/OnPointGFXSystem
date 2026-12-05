import { z } from 'zod';
import { pickTeamColor, pickTextColor } from './contrast.ts';

// theme.json: the few numbers a stylesheet cannot carry. Everything visual lives in theme.css.
export const ThemeConfig = z.object({
  name: z.string().min(1),
  /** Fraction of the stage kept clear on each side. 0.05 gives the 90 percent title-safe area. */
  safeMargin: z.number().min(0).max(0.2).default(0.05),
  /** Where the corner bug sits, in pixels from the title-safe edge. */
  bug: z.object({ top: z.number(), right: z.number() }).default({ top: 0, right: 0 }),
  /** Where lower thirds sit, in pixels from the title-safe edge. */
  lowerThird: z.object({ left: z.number(), bottom: z.number() }).default({ left: 0, bottom: 48 }),
});
export type ThemeConfig = z.infer<typeof ThemeConfig>;

export const defaultThemeConfig: ThemeConfig = ThemeConfig.parse({ name: 'default' });

export class ThemeError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ThemeError';
  }
}

export interface LoadThemeOptions {
  /** Folder URL of the theme, such as "/themes/studio-gray/". */
  baseUrl: string;
  doc?: Document;
  fetchImpl?: typeof fetch;
  /** Give up waiting for the stylesheet after this long. Default 5000. */
  timeoutMs?: number;
}

/**
 * Loads a theme: reads theme.json, adds theme.css to the page and waits for it and for fonts.
 * Throws ThemeError on a bad theme.json so the caller can log it and use defaultThemeConfig.
 * A stylesheet that is slow or missing never blocks the stage: it resolves after the timeout.
 */
export async function loadTheme(options: LoadThemeOptions): Promise<ThemeConfig> {
  const doc = options.doc ?? document;
  const base = options.baseUrl.endsWith('/') ? options.baseUrl : `${options.baseUrl}/`;
  const fetchImpl = options.fetchImpl ?? fetch;

  let config: ThemeConfig;
  try {
    const response = await fetchImpl(`${base}theme.json`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    config = ThemeConfig.parse(await response.json());
  } catch (error) {
    throw new ThemeError(`Could not read ${base}theme.json: ${(error as Error).message}`, {
      cause: error,
    });
  }

  const link = doc.createElement('link');
  link.rel = 'stylesheet';
  link.href = `${base}theme.css`;
  link.dataset['theme'] = config.name;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, options.timeoutMs ?? 5000);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    link.addEventListener('load', done, { once: true });
    link.addEventListener('error', done, { once: true });
    doc.head.append(link);
  });
  await doc.fonts?.ready;
  return config;
}

/** Sets custom properties on an element. */
export function applyVars(el: HTMLElement, vars: Readonly<Record<string, string>>): void {
  for (const [name, value] of Object.entries(vars)) el.style.setProperty(name, value);
}

export interface TeamColors {
  primary: string | null;
  secondary: string | null;
}

/**
 * Custom properties for one team in a graphic, after the contrast checks:
 *   --{side}-color      a team color that stands out from the panel, or the neutral
 *   --{side}-on-color   text that reads on that color
 * so a template writes background: var(--home-color); color: var(--home-on-color).
 * Colors that do not read fall back to the theme's neutral token, never to a guess.
 */
export function teamVars(
  side: string,
  colors: TeamColors,
  panel: string,
): { vars: Record<string, string>; warnings: string[] } {
  const warnings: string[] = [];
  const pick = pickTeamColor(panel, colors.primary, colors.secondary);
  if (!pick.ok) warnings.push(`${side}: team colors do not stand out from the panel`);
  const hex = pick.ok && pick.color ? `#${pick.color.replace(/^#/, '')}` : null;
  const text = pickTextColor(hex);
  if (hex && !text.ok) warnings.push(`${side}: no text color reaches 4.5 to 1 on ${hex}`);
  return {
    vars: {
      [`--${side}-color`]: hex ?? 'var(--neutral)',
      [`--${side}-on-color`]: hex ? text.color : 'var(--text-primary)',
    },
    warnings,
  };
}
