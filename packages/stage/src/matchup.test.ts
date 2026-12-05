import { describe, expect, it } from 'vitest';
import { colorDistance, pickMatchupColors, SAME_COLOR_DISTANCE } from './contrast.ts';
import { matchupVars } from './theme.ts';

const PANEL = '#1f2328';
const WKU = { primary: 'c60c30', secondary: 'ffffff' };
const NAVY = { primary: '182142', secondary: 'c8102e' };
const GREEN = { primary: '3a7d2c', secondary: 'ffffff' };
// The panel and ratio the final score uses for its team blocks.
const MIN = 1.2;

describe('colorDistance', () => {
  it('is zero for the same color and large for different ones', () => {
    expect(colorDistance('c60c30', '#C60C30')).toBeCloseTo(0, 5);
    expect(colorDistance('c60c30', '182142')).toBeGreaterThan(40);
    expect(colorDistance('000000', 'ffffff')).toBeCloseTo(100, 0);
  });
  it('sees two reds as close and a red and a green of equal lightness as far', () => {
    expect(colorDistance('c60c30', 'c8102e')).toBeLessThan(SAME_COLOR_DISTANCE);
    expect(colorDistance('c60c30', '3a7d2c')).toBeGreaterThan(SAME_COLOR_DISTANCE);
  });
  it('is null when a color cannot be read', () => {
    expect(colorDistance(null, 'ffffff')).toBeNull();
    expect(colorDistance('red', 'ffffff')).toBeNull();
  });
});

describe('pickMatchupColors', () => {
  it('leaves two different teams alone', () => {
    const out = pickMatchupColors(PANEL, { away: GREEN, home: WKU }, 'home', MIN);
    expect(out.clash).toBeNull();
    expect(out.away.color).toBe('3a7d2c');
    expect(out.home.color).toBe('c60c30');
  });

  it('changes the other team, never the kept one, when both are red', () => {
    const red = { primary: 'c8102e', secondary: 'ffffff' };
    const out = pickMatchupColors(PANEL, { away: red, home: WKU }, 'home', MIN);
    expect(out.home.color).toBe('c60c30');
    expect(out.away.color).toBe('ffffff');
    expect(out.clash).toEqual({ side: 'away', kept: 'c60c30', used: 'secondary' });
  });

  it('keeps whichever side is named', () => {
    const red = { primary: 'c8102e', secondary: 'ffffff' };
    const out = pickMatchupColors(PANEL, { away: red, home: WKU }, 'away', MIN);
    expect(out.away.color).toBe('c8102e');
    expect(out.home.color).toBe('ffffff');
    expect(out.clash?.side).toBe('home');
  });

  it('uses the neutral when the other team has nothing different to offer', () => {
    const allRed = { primary: 'c8102e', secondary: 'b00e28' };
    const out = pickMatchupColors(PANEL, { away: allRed, home: WKU }, 'home', MIN);
    expect(out.away.ok).toBe(false);
    expect(out.away.color).toBeNull();
    expect(out.clash?.used).toBe('neutral');
  });

  it('uses the neutral for a navy team whose swap color is a red, next to a red team', () => {
    // Belmont against WKU. Navy is too close to the panel, so its secondary red is used, which
    // then looks like WKU's red. Navy cannot come back, so the block goes neutral.
    const out = pickMatchupColors(PANEL, { away: NAVY, home: WKU }, 'home', MIN);
    expect(out.home.color).toBe('c60c30');
    expect(out.away.color).toBeNull();
    expect(out.clash).toEqual({ side: 'away', kept: 'c60c30', used: 'neutral' });
  });

  it('does nothing when a side has no usable color', () => {
    const none = { primary: null, secondary: null };
    const out = pickMatchupColors(PANEL, { away: none, home: WKU }, 'home', MIN);
    expect(out.clash).toBeNull();
    expect(out.away.ok).toBe(false);
  });
});

describe('matchupVars', () => {
  it('sets variables for both sides and says why a side changed', () => {
    const red = { primary: 'c8102e', secondary: 'ffffff' };
    const { vars, warnings } = matchupVars({ away: red, home: WKU }, PANEL, 'home', MIN);
    expect(vars['--home-color']).toBe('#c60c30');
    expect(vars['--away-color']).toBe('#ffffff');
    expect(vars['--away-on-color']).toBe('#000000');
    expect(warnings).toEqual([
      "away: team color looks like the other team's, so its secondary color is used",
    ]);
  });

  it('gives no clash warning for different teams', () => {
    const { warnings } = matchupVars({ away: GREEN, home: WKU }, PANEL, 'home', MIN);
    expect(warnings).toEqual([]);
  });
});
