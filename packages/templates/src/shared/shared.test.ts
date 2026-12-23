// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Player, Team } from '@extra-point/schema';
import type { MountContext } from '../contract.ts';
import { lintTemplateCss } from '../lint.ts';
import { PlayerLook, TeamLook, playerLookFromPlayer, teamLookFromTeam, winLoss } from './data.ts';
import { drawHeadline, drawPhoto, drawPlate, splitName } from './parts.ts';

const logs: string[] = [];
const ctx: MountContext = {
  panel: '#1f2328',
  backdrop: '#16191d',
  log: (_level, message) => logs.push(message),
};
const prov = { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' };
const team: Team = {
  id: 'wku',
  school: 'Western Kentucky',
  shortName: 'WKU',
  abbrev: 'WKU',
  mascot: 'Hilltoppers',
  conference: 'Conference USA',
  colors: { primary: 'c8102e', secondary: null },
  logos: { primary: 'assets/logos/wku.png', onDark: null, onLight: null },
  sourceIds: {},
  prov,
};
const player = (over: Partial<Player> = {}): Player => ({
  id: 'wku-football-1',
  teamId: 'wku',
  sport: 'football',
  season: '2026-27',
  firstName: 'Brock',
  lastName: 'Glenn',
  displayName: 'Brock Glenn',
  jersey: '11',
  position: 'QB',
  classYear: 'Sr',
  hometown: null,
  height: null,
  headshot: { cutout: 'assets/headshots/wku-football-1.webp', original: null, source: 'espn' },
  prov,
  ...over,
});

describe('data from schema entities', () => {
  it('makes a team look with asset URLs', () => {
    const look = teamLookFromTeam(team, (p) => `/data/${p}`);
    expect(TeamLook.parse(look)).toMatchObject({
      name: 'Western Kentucky',
      abbrev: 'WKU',
      logo: '/data/assets/logos/wku.png',
      logoOnDark: null,
    });
  });

  it('makes a player look, with the short form and the cutout', () => {
    const look = playerLookFromPlayer(player(), team, (p) => `/data/${p}`);
    expect(PlayerLook.parse(look)).toMatchObject({
      name: 'Brock Glenn',
      shortName: 'B. Glenn',
      number: '11',
      position: 'QB',
      classYear: 'Sr',
      headshot: '/data/assets/headshots/wku-football-1.webp',
    });
    const none = playerLookFromPlayer(
      player({ headshot: { cutout: null, original: null, source: null } }),
      team,
    );
    expect(none.headshot).toBeNull();
  });

  it('keeps a jersey of 00 as text, and trims empty text to null', () => {
    const look = PlayerLook.parse({
      ...playerLookFromPlayer(player({ jersey: '00' }), team),
      position: '  ',
    });
    expect(look.number).toBe('00');
    expect(look.position).toBeNull();
  });

  it('prints records with ties only when the sport has them', () => {
    expect(winLoss({ wins: 8, losses: 2, ties: null })).toBe('8-2');
    expect(winLoss({ wins: 8, losses: 2, ties: 1 })).toBe('8-2-1');
  });
});

describe('drawPlate', () => {
  const make = () => {
    const logo = document.createElement('img');
    const mono = document.createElement('span');
    return { logo, mono };
  };
  const look = TeamLook.parse(teamLookFromTeam(team));

  it('shows the logo when there is one', () => {
    const parts = make();
    drawPlate(parts, look, ctx);
    expect(parts.logo.hidden).toBe(false);
    expect(parts.mono.hidden).toBe(true);
    expect(parts.logo.getAttribute('src')).toBe('assets/logos/wku.png');
  });

  it('shows the abbreviation when there is no logo', () => {
    const parts = make();
    drawPlate(parts, { ...look, logo: null }, ctx);
    expect(parts.logo.hidden).toBe(true);
    expect(parts.mono.hidden).toBe(false);
    expect(parts.mono.textContent).toBe('WKU');
  });

  it('falls back to the abbreviation, and logs, when the logo does not load', () => {
    const parts = make();
    logs.length = 0;
    drawPlate(parts, look, ctx);
    parts.logo.onerror?.(new Event('error'));
    expect(parts.mono.hidden).toBe(false);
    expect(logs.join(' ')).toContain('did not load');
  });
});

describe('drawPhoto', () => {
  const make = () => ({
    box: document.createElement('div'),
    img: document.createElement('img'),
    number: document.createElement('div'),
    logo: document.createElement('img'),
    mono: document.createElement('span'),
  });
  const look = (over: Partial<PlayerLook> = {}) =>
    PlayerLook.parse({ ...playerLookFromPlayer(player(), team), ...over });

  it('shows the cutout when there is one', () => {
    const parts = make();
    drawPhoto(parts, look(), ctx);
    expect(parts.box.dataset['photo']).toBe('cutout');
    expect(parts.img.hidden).toBe(false);
    expect(parts.number.hidden).toBe(true);
  });

  it('with no cutout, draws the jersey number large over the team logo', () => {
    const parts = make();
    drawPhoto(parts, look({ headshot: null }), ctx);
    expect(parts.box.dataset['photo']).toBe('none');
    expect(parts.img.hidden).toBe(true);
    expect(parts.number.hidden).toBe(false);
    expect(parts.number.textContent).toBe('11');
    expect(parts.logo.hidden).toBe(false);
  });

  it('with no cutout and no number, leaves the number empty and marks it, so the logo is what shows', () => {
    const parts = make();
    drawPhoto(parts, look({ headshot: null, number: null }), ctx);
    expect(parts.number.textContent).toBe('');
    expect(parts.number.hasAttribute('data-empty')).toBe(true);
  });

  it('draws a tiled logo under a photo field that keeps its logo, pointing at the team logo', () => {
    const parts = make();
    parts.box.classList.add('xp-photo-wm');
    drawPhoto(parts, look(), ctx);
    const tile = parts.box.querySelector('svg.xp-photo-tile');
    expect(tile).not.toBeNull();
    expect(parts.box.firstElementChild).toBe(tile);
    const hrefs = [...(tile?.querySelectorAll('image') ?? [])].map((i) => i.getAttribute('href'));
    expect(hrefs.length).toBeGreaterThan(1);
    expect(new Set(hrefs)).toEqual(new Set([look().team.logo]));
    // Drawing again reuses the same tile.
    drawPhoto(parts, look(), ctx);
    expect(parts.box.querySelectorAll('svg.xp-photo-tile')).toHaveLength(1);
  });

  it('draws the version that shows on the team color, except on a dark panel', () => {
    const team = { ...look().team, logo: 'usual.png', logoOnColor: 'shows.png' };
    const parts = make();
    parts.box.classList.add('xp-photo-wm');
    drawPhoto(parts, look({ team }), ctx);
    expect(parts.logo.getAttribute('src')).toBe('shows.png');
    expect(parts.box.querySelector('svg.xp-photo-tile image')?.getAttribute('href')).toBe(
      'shows.png',
    );
    drawPlate({ logo: parts.logo, mono: parts.mono }, team, ctx, 'panel');
    expect(parts.logo.getAttribute('src')).toBe('usual.png');
  });

  it('gives each tile its own pattern, so two cards keep their own logos', () => {
    const a = make();
    const b = make();
    a.box.classList.add('xp-photo-wm');
    b.box.classList.add('xp-photo-wm');
    drawPhoto(a, look(), ctx);
    drawPhoto(b, look(), ctx);
    const id = (box: HTMLElement) => box.querySelector('pattern')?.getAttribute('id');
    expect(id(a.box)).not.toBe(id(b.box));
    expect(a.box.querySelector('rect')?.getAttribute('fill')).toBe(`url(#${id(a.box)})`);
  });

  it('hides the tile when the team has no logo, and draws none on a field that drops the logo', () => {
    const none = make();
    none.box.classList.add('xp-photo-wm');
    drawPhoto(none, look({ team: { ...look().team, logo: null } }), ctx);
    expect(none.box.querySelector('svg.xp-photo-tile')?.hasAttribute('hidden')).toBe(true);
    const plain = make();
    drawPhoto(plain, look(), ctx);
    expect(plain.box.querySelector('svg.xp-photo-tile')).toBeNull();
  });

  it('falls back, and logs, when the cutout does not load', () => {
    const parts = make();
    logs.length = 0;
    drawPhoto(parts, look(), ctx);
    parts.img.onerror?.(new Event('error'));
    expect(parts.box.dataset['photo']).toBe('none');
    expect(parts.number.hidden).toBe(false);
    expect(logs.join(' ')).toContain('Headshot for Brock Glenn did not load');
  });
});

describe('drawHeadline', () => {
  it('draws the band when there is text, and hides it when there is not', () => {
    const root = document.createElement('div');
    const band = document.createElement('header');
    const text = document.createElement('div');
    expect(drawHeadline(root, band, text, 'Week 6 results')).toBe('Week 6 results');
    expect(band.hidden).toBe(false);
    expect(root.hasAttribute('data-headline')).toBe(true);
    expect(drawHeadline(root, band, text, '   ')).toBeNull();
    expect(band.hidden).toBe(true);
    expect(root.hasAttribute('data-headline')).toBe(false);
  });
});

describe('shared.css', () => {
  it('passes the theme lint and has no chroma green', () => {
    const css = readFileSync(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'shared.css'),
      'utf8',
    );
    expect(lintTemplateCss(css, 'shared/shared.css')).toEqual([]);
    expect(css).not.toMatch(/#0f0\b|#00ff00|lime/i);
  });
});

describe('splitName', () => {
  it('puts the first name over the surname', () => {
    expect(splitName('Teagan Moore')).toEqual({ first: 'Teagan', last: 'Moore' });
    expect(splitName('Emondrek Erkins-Ford')).toEqual({ first: 'Emondrek', last: 'Erkins-Ford' });
  });

  it('keeps a generational suffix with the surname', () => {
    expect(splitName("De'Aaron Fox Jr.")).toEqual({ first: "De'Aaron", last: 'Fox Jr.' });
    expect(splitName('Mike Smith III')).toEqual({ first: 'Mike', last: 'Smith III' });
  });

  it('treats a one-word name as all surname, and a middle name as part of the first', () => {
    expect(splitName('Pelé')).toEqual({ first: '', last: 'Pelé' });
    expect(splitName('Mary Jane Watson')).toEqual({ first: 'Mary Jane', last: 'Watson' });
  });
});

describe('drawPhoto number over the cutout', () => {
  const parts = () => {
    const box = document.createElement('div');
    const mk = (tag: string) => document.createElement(tag);
    return {
      box,
      img: mk('img') as HTMLImageElement,
      number: mk('span'),
      logo: mk('img') as HTMLImageElement,
      mono: mk('span'),
    };
  };
  const player = (headshot: string | null) =>
    PlayerLook.parse({
      name: 'A B',
      number: '30',
      headshot,
      team: { name: 'Team', abbrev: 'TM', colors: { primary: '#b01e24', secondary: null } },
    });

  it('hides the number over a cutout unless the template asks for it', () => {
    const a = parts();
    drawPhoto(a, player('x.webp'), ctx);
    expect(a.number.hidden).toBe(true);
    const b = parts();
    drawPhoto(b, player('x.webp'), ctx, { numberOverCutout: true });
    expect(b.number.hidden).toBe(false);
    expect(b.number.textContent).toBe('30');
  });
});
