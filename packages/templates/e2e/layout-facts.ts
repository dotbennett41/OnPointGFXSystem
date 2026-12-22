import type { Page } from '@playwright/test';

// The layout checks every drawn graphic must pass, shared by the edge-case tests and the smoke
// render of real data. Each list is empty when the graphic is fine.

/** The title-safe area at 1920 by 1080: 5% in from each edge. */
export const SAFE = { left: 96, top: 54, right: 1824, bottom: 1026 };

export interface LayoutFacts {
  overflowFit: string[];
  outsideSafe: string[];
  clipped: string[];
  lowContrast: string[];
  greenish: string[];
  emptyVisible: string[];
}

export function layoutFacts(page: Page): Promise<LayoutFacts> {
  return page.evaluate(
    ({ safe }) => {
      const root = document.querySelector('.xp-graphic') as HTMLElement;
      const out = {
        overflowFit: [] as string[],
        outsideSafe: [] as string[],
        clipped: [] as string[],
        lowContrast: [] as string[],
        greenish: [] as string[],
        emptyVisible: [] as string[],
      };
      const rgb = (v: string) =>
        (v.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number) as [number, number, number];
      const lum = ([r, g, b]: number[]) => {
        const f = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      const ratio = (a: number[], b: number[]) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return (hi! + 0.05) / (lo! + 0.05);
      };
      const label = (el: Element) =>
        `${el.tagName.toLowerCase()}.${(el as HTMLElement).className || ''}`;

      for (const el of root.querySelectorAll<HTMLElement>('*')) {
        const style = getComputedStyle(el);
        if (el.hidden || style.display === 'none') continue;
        if (el.dataset['fit'] === 'overflow')
          out.overflowFit.push(`${label(el)} "${el.textContent}"`);

        // Text must fit its box. Truncation by ellipsis counts as not fitting.
        const hasText = [...el.childNodes].some(
          (n) => n.nodeType === 3 && (n.textContent ?? '').trim() !== '',
        );
        if (
          hasText &&
          el.scrollWidth > el.clientWidth + 1 &&
          el.tagName !== 'TD' &&
          el.tagName !== 'TH'
        ) {
          out.clipped.push(`${label(el)} "${el.textContent}" ${el.scrollWidth}>${el.clientWidth}`);
        }

        if (!el.closest('[data-bleed], [data-clipped]')) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            const tolerance = 1;
            if (
              r.left < safe.left - tolerance ||
              r.top < safe.top - tolerance ||
              r.right > safe.right + tolerance ||
              r.bottom > safe.bottom + tolerance
            )
              out.outsideSafe.push(
                `${label(el)} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`,
              );
          }
        }

        // Text on a team color must be readable: 4.5 to 1.
        if (hasText) {
          let bg = el;
          let color = rgb(style.backgroundColor);
          let alpha = style.backgroundColor.startsWith('rgba')
            ? Number(style.backgroundColor.match(/[\d.]+/g)?.[3])
            : 1;
          while (alpha === 0 && bg.parentElement && root.contains(bg.parentElement)) {
            bg = bg.parentElement;
            const s = getComputedStyle(bg).backgroundColor;
            color = rgb(s);
            alpha = s.startsWith('rgba') ? Number(s.match(/[\d.]+/g)?.[3]) : 1;
          }
          if (alpha !== 0 && ratio(rgb(style.color), color) < 4.5) {
            out.lowContrast.push(
              `${label(el)} "${el.textContent}" ${ratio(rgb(style.color), color).toFixed(2)}`,
            );
          }
        }

        // The template and theme must not use chroma green, so the fallback output keys cleanly.
        for (const value of [style.backgroundColor, style.color, style.borderTopColor]) {
          const [r, g, b] = rgb(value);
          if (value && g! > 150 && r! < 110 && b! < 110) out.greenish.push(`${label(el)} ${value}`);
        }
      }
      return out;
    },
    { safe: SAFE },
  );
}
