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

/** The logo for a pane in the team's own color: the usual one, unless it would vanish there. */
const paneLogo = (team: TeamLook): string | null => team.logoOnColor ?? team.logo;

/**
 * A team's logo, or its abbreviation when the logo is missing or fails to load. It is drawn for a pane
 * in the team's color; pass `on: 'panel'` where the background is the show's own dark panel.
 */
export function drawPlate(
  parts: PlateParts,
  team: TeamLook,
  ctx: MountContext,
  on: 'team-color' | 'panel' = 'team-color',
): void {
  const src = on === 'panel' ? team.logo : paneLogo(team);
  parts.mono.textContent = team.abbrev;
  const showMono = () => {
    parts.logo.hidden = true;
    parts.mono.hidden = false;
  };
  if (!src) {
    parts.logo.removeAttribute('src');
    showMono();
    return;
  }
  parts.logo.hidden = false;
  parts.mono.hidden = true;
  parts.logo.onerror = () => {
    ctx.log('warn', `Logo for ${team.name} did not load: ${src}`);
    showMono();
  };
  if (parts.logo.getAttribute('src') !== src) parts.logo.src = src;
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

const SVG_NS = 'http://www.w3.org/2000/svg';
let tileCount = 0;

/**
 * The tiled logo behind a photo: offset rows of the team's logo, turned a few degrees, drawn as an
 * inline SVG pattern so it needs no measuring and looks the same at any card size. The geometry is
 * in the pattern's own units (a 330 by 480 card), and the SVG scales it to the box. The theme
 * decides whether it shows (--photo-tile-opacity) and its look (--photo-tile-filter).
 */
function tileFor(box: HTMLElement): { svg: SVGSVGElement; images: SVGImageElement[] } {
  const found = box.querySelector<SVGSVGElement>(':scope > svg.xp-photo-tile');
  if (found) return { svg: found, images: [...found.querySelectorAll('image')] };
  const size = 104;
  const gap = 34;
  const step = size + gap;
  const id = `xp-tile-${(tileCount += 1)}`;
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'xp-photo-tile');
  svg.setAttribute('viewBox', '0 0 330 480');
  svg.setAttribute('preserveAspectRatio', 'xMidYMid slice');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset['p'] = 'wm';
  // It runs past the card on purpose, and the card clips it.
  svg.dataset['clipped'] = '';
  const pattern = document.createElementNS(SVG_NS, 'pattern');
  pattern.setAttribute('id', id);
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('width', String(step));
  pattern.setAttribute('height', String(step * 2));
  pattern.setAttribute('patternTransform', 'rotate(-12)');
  const images = [0, 1].map((row) => {
    const image = document.createElementNS(SVG_NS, 'image');
    image.setAttribute('x', String(row === 0 ? 0 : step / 2));
    image.setAttribute('y', String(row * step));
    image.setAttribute('width', String(size));
    image.setAttribute('height', String(size));
    image.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    pattern.append(image);
    return image;
  });
  // The second row repeats half a step across, and a third image closes the seam at the pattern's edge.
  const wrap = document.createElementNS(SVG_NS, 'image');
  wrap.setAttribute('x', String(-step / 2));
  wrap.setAttribute('y', String(step));
  wrap.setAttribute('width', String(size));
  wrap.setAttribute('height', String(size));
  wrap.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  pattern.append(wrap);
  images.push(wrap);
  const rect = document.createElementNS(SVG_NS, 'rect');
  rect.setAttribute('x', '-500');
  rect.setAttribute('y', '-500');
  rect.setAttribute('width', '1400');
  rect.setAttribute('height', '1500');
  rect.setAttribute('fill', `url(#${id})`);
  svg.append(pattern, rect);
  box.prepend(svg);
  return { svg, images };
}

/** Points the tile at the team's logo, or hides it when the team has none. */
function drawTile(box: HTMLElement, logo: string | null): void {
  if (!box.classList.contains('xp-photo-wm')) return;
  const { svg, images } = tileFor(box);
  svg.toggleAttribute('hidden', !logo);
  for (const image of images) {
    if (logo) image.setAttribute('href', logo);
    else image.removeAttribute('href');
  }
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
  drawTile(parts.box, paneLogo(player.team));
  // A big logo runs past the card on purpose, and the card clips it.
  if (parts.box.classList.contains('xp-photo-wm')) parts.logo.dataset['clipped'] = '';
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
