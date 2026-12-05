import { fitText, type FitOptions } from '@extra-point/stage';

/** Builds the template's static HTML into a root element. */
export function fromHtml(html: string, className: string): HTMLElement {
  const holder = document.createElement('template');
  holder.innerHTML = html.trim();
  const root = holder.content.firstElementChild;
  if (!(root instanceof HTMLElement)) throw new Error(`Template ${className} has no root element`);
  root.classList.add(className);
  return root;
}

/** The element with this data-slot. Throws if the template HTML lost it, which a test catches. */
export function slot<T extends HTMLElement = HTMLElement>(root: HTMLElement, name: string): T {
  const found = root.querySelector<T>(`[data-slot="${name}"]`);
  if (!found) throw new Error(`Template is missing slot "${name}"`);
  return found;
}

/** Sets text, and hides the slot's wrapper when there is none, so no empty bar is ever drawn. */
export function setOptionalText(el: HTMLElement, text: string | null, wrapper: HTMLElement = el) {
  const value = text?.trim() ? text.trim() : null;
  el.textContent = value ?? '';
  wrapper.hidden = value === null;
  return value;
}

/** Fits an element, and reports through the context when even the shortest form overflowed. */
export function fitSlot(
  el: HTMLElement,
  candidates: readonly string[],
  options: FitOptions,
  log: (level: 'warn', message: string) => void,
  label: string,
): void {
  const result = fitText(el, candidates, options);
  if (!result.fits) log('warn', `${label} does not fit at ${options.minPx}px: "${result.text}"`);
}

/** The initials-and-surname short form for a person: "Bartholomew Featherstone" to "B. Featherstone". */
export function shortPerson(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.trim();
  return `${(parts[0] ?? '').charAt(0)}. ${parts.slice(1).join(' ')}`;
}
