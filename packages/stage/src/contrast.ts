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
