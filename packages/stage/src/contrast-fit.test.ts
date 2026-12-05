import { describe, expect, it } from 'vitest';
import { chooseText, searchFit } from './fit-text.ts';
import { contrastRatio, luminance, parseColor, pickTeamColor, pickTextColor } from './contrast.ts';
import { teamVars } from './theme.ts';

describe('colors', () => {
  it('reads hex with or without a hash and in short form', () => {
    expect(parseColor('#e13a3e')).toEqual([225, 58, 62]);
    expect(parseColor('E13A3E')).toEqual([225, 58, 62]);
    expect(parseColor('#fff')).toEqual([255, 255, 255]);
  });
  it('rejects anything else, including nothing', () => {
    for (const bad of ['', 'red', '#12', '#12345g', null, undefined])
      expect(parseColor(bad)).toBeNull();
  });
  it('matches the WCAG reference values', () => {
    expect(luminance([255, 255, 255])).toBeCloseTo(1, 5);
    expect(luminance([0, 0, 0])).toBe(0);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 3);
    expect(contrastRatio('#777777', '#ffffff')).toBeCloseTo(4.48, 1);
    expect(contrastRatio('red', '#fff')).toBeNull();
  });
});

describe('pickTextColor', () => {
  it('uses white on a dark team color and black on a light one', () => {
    expect(pickTextColor('#00205b').color).toBe('#ffffff');
    expect(pickTextColor('#ffcd00').color).toBe('#000000');
  });
  it('always reaches 4.5 to 1 with pure black and white, and flags a theme text color that cannot', () => {
    // The worst case for black and white is a mid gray, about 4.6 to 1.
    expect(pickTextColor('#777777').ok).toBe(true);
    const muted = pickTextColor('#808080', { light: '#c8c8c8', dark: '#404040' });
    expect(muted.ok).toBe(false);
  });
  it('copes with a missing color', () => {
    expect(pickTextColor(null)).toEqual({ color: '#ffffff', ratio: null, ok: false });
  });
});

describe('pickTeamColor', () => {
  const panel = '#1f2328';
  it('keeps the primary when it stands out from the panel', () => {
    expect(pickTeamColor(panel, 'e13a3e', 'ffffff')).toEqual({
      color: 'e13a3e',
      swapped: false,
      ok: true,
    });
  });
  it('swaps to the secondary when the primary blends into the panel', () => {
    expect(pickTeamColor(panel, '14181d', 'ffcd00')).toEqual({
      color: 'ffcd00',
      swapped: true,
      ok: true,
    });
  });
  it('reports when nothing stands out, and when colors are missing', () => {
    expect(pickTeamColor(panel, '14181d', '1a1e23').ok).toBe(false);
    expect(pickTeamColor(panel, null, null)).toEqual({ color: null, swapped: false, ok: false });
  });
});

describe('teamVars', () => {
  it('gives a color and readable text, or the neutral with a warning', () => {
    const good = teamVars('home', { primary: 'e13a3e', secondary: 'ffffff' }, '#1f2328');
    expect(good.vars['--home-color']).toBe('#e13a3e');
    expect(good.vars['--home-on-color']).toMatch(/^#(fff|000)/);
    const none = teamVars('away', { primary: null, secondary: null }, '#1f2328');
    expect(none.vars['--away-color']).toBe('var(--neutral)');
    expect(none.warnings).toHaveLength(1);
  });
});

describe('searchFit', () => {
  const widthAt = (chars: number) => (px: number) => chars * px * 0.5 <= 600;
  it('returns max when it fits', () => {
    expect(searchFit(20, 60, widthAt(10))).toEqual({ px: 60, fits: true });
  });
  it('finds the largest size that fits', () => {
    // 24 characters: 24 * px * 0.5 <= 600 means px <= 50.
    expect(searchFit(20, 80, widthAt(24))).toEqual({ px: 50, fits: true });
  });
  it('returns min and fits: false when even min is too big', () => {
    expect(searchFit(40, 80, widthAt(100))).toEqual({ px: 40, fits: false });
  });
  it('works when min equals max', () => {
    expect(searchFit(30, 30, () => true)).toEqual({ px: 30, fits: true });
  });
});

describe('chooseText', () => {
  const fitsAt = (text: string, px: number) => text.length * px * 0.5 <= 600;
  const names = ['Middle Tennessee Blue Raiders', 'Middle Tennessee', 'MTSU'];
  it('shrinks the full name before using a short form', () => {
    const result = chooseText(['Liberty Flames Football', 'Liberty', 'LIB'], 30, 60, fitsAt);
    expect(result.candidate).toBe(0);
    expect(result.px).toBeLessThan(60);
  });
  it('switches to a shorter form when the full text will not fit at the minimum', () => {
    const result = chooseText(names, 50, 60, fitsAt);
    expect(result.candidate).toBeGreaterThan(0);
    expect(result.fits).toBe(true);
  });
  it('returns the last form at min with fits: false when nothing fits', () => {
    const result = chooseText(['x'.repeat(200), 'y'.repeat(100)], 40, 60, fitsAt);
    expect(result).toMatchObject({ text: 'y'.repeat(100), px: 40, fits: false, candidate: 1 });
  });
  it('skips empty candidates and handles none', () => {
    expect(chooseText(['', 'Rice'], 30, 60, fitsAt).text).toBe('Rice');
    expect(chooseText([], 30, 60, fitsAt)).toMatchObject({ text: '', fits: true });
  });
});
