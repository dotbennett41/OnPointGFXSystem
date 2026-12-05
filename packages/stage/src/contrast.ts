// Colors and contrast. Season data stores colors as six hex digits with no "#", and a
// team may have none at all, so every function accepts either form and copes with a miss.

export type Rgb = readonly [number, number, number];

/** Reads "#rgb", "#rrggbb", "rgb" or "rrggbb". Returns null for anything else. */
export function parseColor(input: string | null | undefined): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((input ?? '').trim());
  const hex = match?.[1];
  if (!hex) return null;
  const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as unknown as Rgb;
}

/** WCAG relative luminance, 0 (black) to 1 (white). */
export function luminance([r, g, b]: Rgb): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG contrast ratio, 1 to 21. Null when either color cannot be read. */
export function contrastRatio(a: string | null | undefined, b: string | null | undefined) {
  const first = parseColor(a);
  const second = parseColor(b);
  if (!first || !second) return null;
  const [hi, lo] = [luminance(first), luminance(second)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export interface TextColorChoice {
  color: string;
  ratio: number | null;
  /** False when neither light nor dark text reaches the minimum on this background. */
  ok: boolean;
}

/**
 * Light or dark text for a colored background, whichever reads better. Plan rule: at least
 * 4.5 to 1. An unreadable background gets light text and ok: false.
 */
export function pickTextColor(
  background: string | null | undefined,
  options: { light?: string; dark?: string; min?: number } = {},
): TextColorChoice {
  const { light = '#ffffff', dark = '#000000', min = 4.5 } = options;
  const onLight = contrastRatio(background, light);
  const onDark = contrastRatio(background, dark);
  if (onLight === null || onDark === null) return { color: light, ratio: null, ok: false };
  const useLight = onLight >= onDark;
  const ratio = useLight ? onLight : onDark;
  return { color: useLight ? light : dark, ratio, ok: ratio >= min };
}

export interface TeamColorChoice {
  color: string | null;
  /** True when the secondary color was used because the primary blended into the panel. */
  swapped: boolean;
  /** False when no team color stands out from the panel. The caller should use a neutral. */
  ok: boolean;
}

/**
 * A team color to draw on the theme's panel. The primary color is used unless it sits too close
 * to the panel, in which case the secondary is used if it stands out more. Team colors are data,
 * so this is checked at render time for every graphic.
 */
export function pickTeamColor(
  panel: string,
  primary: string | null | undefined,
  secondary: string | null | undefined,
  minRatio = 3,
): TeamColorChoice {
  const primaryRatio = contrastRatio(primary, panel);
  if (primaryRatio !== null && primaryRatio >= minRatio) {
    return { color: primary ?? null, swapped: false, ok: true };
  }
  const secondaryRatio = contrastRatio(secondary, panel);
  if (
    secondaryRatio !== null &&
    secondaryRatio >= minRatio &&
    secondaryRatio > (primaryRatio ?? 0)
  ) {
    return { color: secondary ?? null, swapped: true, ok: true };
  }
  return { color: primary ?? secondary ?? null, swapped: false, ok: false };
}

/** CIE Lab for an sRGB color, D65. Used only to tell colors apart by eye. */
function lab([r, g, b]: Rgb): [number, number, number] {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)] as [number, number, number];
  const x = (0.4124 * lr + 0.3576 * lg + 0.1805 * lb) / 0.95047;
  const y = 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
  const z = (0.0193 * lr + 0.1192 * lg + 0.9505 * lb) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/**
 * How different two colors look, as CIE76 delta E. About 2 is the smallest difference an eye
 * notices side by side, 20 or more reads as a different color, and red against navy is near 70.
 * Null when either color cannot be read. Contrast ratio cannot do this job: two reds have a
 * ratio near 1 and so do a red and a green of the same lightness.
 */
export function colorDistance(a: string | null | undefined, b: string | null | undefined) {
  const first = parseColor(a);
  const second = parseColor(b);
  if (!first || !second) return null;
  const [l1, a1, b1] = lab(first);
  const [l2, a2, b2] = lab(second);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** Two team colors closer than this read as the same color on screen. */
export const SAME_COLOR_DISTANCE = 30;

export interface MatchupSide {
  primary: string | null | undefined;
  secondary: string | null | undefined;
}

export interface MatchupColors {
  away: TeamColorChoice;
  home: TeamColorChoice;
  /** Set when one side gave up its first choice so the two blocks differ. */
  clash: { side: 'away' | 'home'; kept: string; used: 'secondary' | 'primary' | 'neutral' } | null;
}

/**
 * Colors for both teams in one graphic. Each side is picked as pickTeamColor does. If the two
 * picks look like the same color, the side that is not `keep` changes: first to its other
 * color if that stands out from the panel and differs from the kept side, otherwise to the
 * neutral (color: null, ok: false). The kept side never changes.
 */
export function pickMatchupColors(
  panel: string,
  sides: { away: MatchupSide; home: MatchupSide },
  keep: 'away' | 'home',
  minRatio = 3,
): MatchupColors {
  const away = pickTeamColor(panel, sides.away.primary, sides.away.secondary, minRatio);
  const home = pickTeamColor(panel, sides.home.primary, sides.home.secondary, minRatio);
  const kept = keep === 'away' ? away : home;
  const other = keep === 'away' ? home : away;
  const otherSide: 'away' | 'home' = keep === 'away' ? 'home' : 'away';
  const distance = colorDistance(kept.color, other.color);
  if (!kept.ok || !other.ok || distance === null || distance >= SAME_COLOR_DISTANCE) {
    return { away, home, clash: null };
  }

  // Try the colors the other team has, in a fixed order: the one it is not using, then none.
  const spec = sides[otherSide];
  const alternates = [spec.primary, spec.secondary].filter(
    (c): c is string => !!c && parseColor(c) !== null && c !== other.color,
  );
  for (const candidate of alternates) {
    const ratio = contrastRatio(candidate, panel);
    const apart = colorDistance(kept.color, candidate);
    if (ratio !== null && ratio >= minRatio && apart !== null && apart >= SAME_COLOR_DISTANCE) {
      const choice: TeamColorChoice = {
        color: candidate,
        swapped: candidate === spec.secondary,
        ok: true,
      };
      const used = candidate === spec.secondary ? 'secondary' : 'primary';
      return build(otherSide, choice, used);
    }
  }
  return build(otherSide, { color: null, swapped: false, ok: false }, 'neutral');

  function build(
    side: 'away' | 'home',
    choice: TeamColorChoice,
    used: 'secondary' | 'primary' | 'neutral',
  ): MatchupColors {
    return {
      away: side === 'away' ? choice : away,
      home: side === 'home' ? choice : home,
      clash: { side, kept: kept.color ?? '', used },
    };
  }
}
