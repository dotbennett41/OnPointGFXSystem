// Text fits or shrinks, never overflows. The search is plain arithmetic, tested on its own.
// The browser part measures a real element.

export interface FitResult {
  px: number;
  fits: boolean;
}

/**
 * The largest whole-pixel size from min to max for which fits(size) is true. Assumes smaller
 * text always fits when larger text does. If even min does not fit, returns min with fits: false.
 */
export function searchFit(min: number, max: number, fits: (px: number) => boolean): FitResult {
  if (fits(max)) return { px: max, fits: true };
  if (!fits(min)) return { px: min, fits: false };
  let low = min;
  let high = max;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid;
  }
  return { px: low, fits: true };
}

export interface TextFit extends FitResult {
  text: string;
  /** Index into the candidate list: 0 is the full text, higher means a shorter form was used. */
  candidate: number;
}

/**
 * Tries each candidate text, longest first (full name, short name, abbreviation), shrinking each
 * down to min. The first that fits wins. If none fit, the last candidate is returned at min size
 * with fits: false, so the caller can log it.
 */
export function chooseText(
  candidates: readonly string[],
  min: number,
  max: number,
  fitsAt: (text: string, px: number) => boolean,
): TextFit {
  const options = candidates.filter((c) => c.trim() !== '');
  const list = options.length > 0 ? options : [''];
  let last: TextFit = { text: list[0] ?? '', px: min, fits: false, candidate: 0 };
  for (const [candidate, text] of list.entries()) {
    const result = searchFit(min, max, (px) => fitsAt(text, px));
    last = { ...result, text, candidate };
    if (result.fits) return last;
  }
  return last;
}

export interface FitOptions {
  maxPx: number;
  minPx: number;
  /** Lines allowed. 1 keeps the text on one line. */
  maxLines?: number;
}

/**
 * Sets the element's text and font size so the text fits its box. The element needs a fixed
 * width (and a height for more than one line) from the template's CSS. Sets data-fit to
 * "full", "short" or "overflow" so previews and the log can see what happened.
 */
export function fitText(
  el: HTMLElement,
  candidates: readonly string[],
  options: FitOptions,
): TextFit {
  const maxLines = options.maxLines ?? 1;
  el.style.whiteSpace = maxLines === 1 ? 'nowrap' : 'normal';
  const fitsAt = (text: string, px: number) => {
    el.textContent = text;
    el.style.fontSize = `${px}px`;
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight) || px * 1.2;
    const wideEnough = el.scrollWidth <= el.clientWidth + 0.5;
    // One line is held to one line by nowrap, so only its width can overflow. For more lines,
    // count them by height. A font's glyph box is taller than its line box, so allow a quarter em.
    const shortEnough = maxLines === 1 || el.scrollHeight <= lineHeight * maxLines + px * 0.25;
    return wideEnough && shortEnough;
  };
  const result = chooseText(candidates, options.minPx, options.maxPx, fitsAt);
  el.textContent = result.text;
  el.style.fontSize = `${result.px}px`;
  el.dataset['fit'] = !result.fits ? 'overflow' : result.candidate === 0 ? 'full' : 'short';
  return result;
}
