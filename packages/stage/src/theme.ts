import { z } from 'zod';
import {
  parseColor,
  pickMatchupColors,
  pickTeamColor,
  pickTextColor,
  type TeamColorChoice,
} from './contrast.ts';
import type { Stage } from './stage.ts';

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
  // Fonts in a stylesheet load only when something uses them, so ask for them all now. Otherwise
  // the first graphic would be measured with a fallback font and fit to the wrong widths.
  if (doc.fonts) {
    await Promise.allSettled([...doc.fonts].map((face) => face.load()));
    await doc.fonts.ready;
  }
  return config;
}

/** Puts a theme's numbers on the stage: the title-safe margin and where the bug and lower thirds sit. */
export function applyThemeConfig(stage: Stage, config: ThemeConfig): void {
  stage.setSafeMargin(config.safeMargin);
  applyVars(stage.root, {
    '--bug-top': `${config.bug.top}px`,
    '--bug-right': `${config.bug.right}px`,
    '--lt-left': `${config.lowerThird.left}px`,
    '--lt-bottom': `${config.lowerThird.bottom}px`,
  });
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
  /**
   * How different a team color must be from what it sits on. The default of 3 suits thin marks.
   * A large outlined block can use less: dark navy on a dark panel is still a navy block.
   */
  minRatio = 3,
): { vars: Record<string, string>; warnings: string[] } {
  return varsFromPick(
    side,
    colors,
    pickTeamColor(panel, colors.primary, colors.secondary, minRatio),
  );
}

function varsFromPick(
  side: string,
  colors: TeamColors,
  pick: TeamColorChoice,
): { vars: Record<string, string>; warnings: string[] } {
  const warnings: string[] = [];
  if (!pick.ok) {
    const none = parseColor(colors.primary) === null && parseColor(colors.secondary) === null;
    warnings.push(
      none
        ? `${side}: no team colors in the data, so a neutral block is used`
        : `${side}: team colors do not stand out from the panel`,
    );
  }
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

/**
 * teamVars for two teams in one graphic. When both would be drawn in nearly the same color, the
 * team that is not `keep` (the featured team, normally WKU) changes to its other color, or to
 * the neutral if that does not work either. Sets --away-color, --home-color and their on-colors.
 */
export function matchupVars(
  teams: { away: TeamColors; home: TeamColors },
  panel: string,
  keep: 'away' | 'home',
  minRatio = 3,
): { vars: Record<string, string>; warnings: string[] } {
  const picked = pickMatchupColors(panel, teams, keep, minRatio);
  const away = varsFromPick('away', teams.away, picked.away);
  const home = varsFromPick('home', teams.home, picked.home);
  const warnings = [...away.warnings, ...home.warnings];
  if (picked.clash) {
    const { side, used } = picked.clash;
    warnings.push(
      `${side}: team color looks like the other team's, so ${
        used === 'neutral' ? 'a neutral block is used' : `its ${used} color is used`
      }`,
    );
  }
  return { vars: { ...away.vars, ...home.vars }, warnings };
}
