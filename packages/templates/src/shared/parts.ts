import { applyVars, teamVars } from '@extra-point/stage';
import type { MountContext } from '../contract.ts';
import { fitSlot, setOptionalText } from '../dom.ts';
import type { PlayerLook, TeamLook } from './data.ts';

// Drawing pieces that more than one template uses. Each takes the elements the template's own
// HTML has, so the layout stays in the template and only the behavior is shared.

export interface PlateParts {
  logo: HTMLImageElement;
  mono: HTMLElement;
}

/** A team's logo, or its abbreviation when the logo is missing or fails to load. */
export function drawPlate(parts: PlateParts, team: TeamLook, ctx: MountContext): void {
  parts.mono.textContent = team.abbrev;
  const showMono = () => {
    parts.logo.hidden = true;
    parts.mono.hidden = false;
  };
  if (!team.logo) {
    parts.logo.removeAttribute('src');
    showMono();
    return;
  }
  parts.logo.hidden = false;
  parts.mono.hidden = true;
  parts.logo.onerror = () => {
    ctx.log('warn', `Logo for ${team.name} did not load: ${team.logo}`);
    showMono();
  };
  if (parts.logo.getAttribute('src') !== team.logo) parts.logo.src = team.logo;
}

/**
 * Sets a team's color variables on a root: `--<name>-color` and `--<name>-on-color`, the color
 * and the text that reads on it. Logs when the team has no usable color.
 */
export function drawTeamColor(
  root: HTMLElement,
  name: string,
  team: TeamLook,
  ctx: MountContext,
): void {
  const { vars, warnings } = teamVars(name, team.colors);
  applyVars(root, vars);
  for (const warning of warnings) ctx.log('warn', `${team.name}: ${warning}`);
}

/** Shows the headline in its band, or hides the band, and says so on the root. */
export function drawHeadline(
  root: HTMLElement,
  band: HTMLElement,
  text: HTMLElement,
  headline: string | null,
): string | null {
  const value = setOptionalText(text, headline, band);
  root.toggleAttribute('data-headline', value !== null);
  return value;
}

/** Fits the headline: it shrinks to a minimum, and may take two lines. */
export function fitHeadline(
  text: HTMLElement,
  headline: string | null,
  ctx: MountContext,
  maxPx = 84,
): void {
  if (headline) fitSlot(text, [headline], { maxPx, minPx: 44, maxLines: 2 }, ctx.log, 'Headline');
}

export interface PhotoParts {
  /** The box, which carries the team color behind the cutout or the fallback. */
  box: HTMLElement;
  img: HTMLImageElement;
  /** The jersey number, large, for a player with no photo. */
  number: HTMLElement;
  logo: HTMLImageElement;
  mono: HTMLElement;
}

/**
 * A player's cutout, or when there is none (or it fails to load) the team's color with the
 * jersey number large over the team's logo. A player with neither number nor logo shows the
 * team's abbreviation. The box says which it is drawing in `data-photo`.
 */
export function drawPhoto(
  parts: PhotoParts,
  player: PlayerLook,
  ctx: MountContext,
  options: { numberOverCutout?: boolean } = {},
): void {
  const fallback = () => {
    parts.box.dataset['photo'] = 'none';
    parts.img.hidden = true;
    parts.number.hidden = false;
    parts.number.textContent = player.number ?? '';
    parts.number.toggleAttribute('data-empty', player.number === null);
  };
  drawPlate({ logo: parts.logo, mono: parts.mono }, player.team, ctx);
  if (!player.headshot) {
    parts.img.removeAttribute('src');
    fallback();
    return;
  }
  parts.box.dataset['photo'] = 'cutout';
  parts.img.hidden = false;
  // A template can keep the number in the corner over the cutout; the others hide it.
  parts.number.hidden = !(options.numberOverCutout && player.number !== null);
  parts.number.textContent = player.number ?? '';
  parts.img.onerror = () => {
    ctx.log('warn', `Headshot for ${player.name} did not load: ${player.headshot}`);
    parts.img.removeAttribute('src');
    fallback();
  };
  if (parts.img.getAttribute('src') !== player.headshot) parts.img.src = player.headshot;
}

/**
 * A player's name in two parts for a layout with a small first name over a large surname. A
 * generational suffix stays with the surname ("Fox Jr."). A one-word name is all surname.
 */
export function splitName(name: string): { first: string; last: string } {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { first: '', last: words[0] ?? name.trim() };
  const suffix = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
  const take = suffix.test(words[words.length - 1] ?? '') && words.length > 2 ? 2 : 1;
  return { first: words.slice(0, -take).join(' '), last: words.slice(-take).join(' ') };
}

/**
 * Puts an element's text inside one span, so a motion preset can roll the text up out of the
 * element (which masks it). Fitting rewrites an element's text, so call this after each fit.
 */
export function wrapText(el: HTMLElement): void {
  const text = el.textContent ?? '';
  const span = el.ownerDocument.createElement('span');
  span.textContent = text;
  el.replaceChildren(span);
}

/**
 * Tells the stage which background this full-screen graphic wants: the sport's id, or nothing for
 * the flat theme color. Call it when the graphic is drawn and again on every update.
 */
export function setBackground(root: HTMLElement, sport: string | null | undefined): void {
  if (sport) root.dataset['bg'] = sport;
  else delete root.dataset['bg'];
}
