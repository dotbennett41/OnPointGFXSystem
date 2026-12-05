import { describe, expect, it } from 'vitest';
import { lintTemplateCss, lintTemplateHtml } from './lint.ts';

describe('lintTemplateCss: what it refuses', () => {
  const bad: [string, string][] = [
    ['hex color', '.a{color:#fff}'],
    ['short hex in a shorthand', '.a{border:2px solid #abc}'],
    ['rgb()', '.a{background:rgb(0,0,0)}'],
    ['hsla()', '.a{background:hsla(10,50%,50%,.5)}'],
    ['color-mix()', '.a{background:color-mix(in srgb, red, blue)}'],
    ['named color', '.a{color:red}'],
    ['named color in a shorthand', '.a{border:1px solid white}'],
    ['hard-coded font family', '.a{font-family:Arial, sans-serif}'],
    ['hard-coded font shorthand', '.a{font:12px Georgia}'],
    ['hard-coded transition', '.a{transition:opacity 300ms}'],
    ['hard-coded animation in seconds', '.a{animation:x .5s linear}'],
    ['hard-coded delay', '.a{animation-delay:2s}'],
    ['a color hidden in a custom property', ':root{--accent:#fff}'],
    ['a duration hidden in a custom property', '.a{--wait:300ms}'],
  ];
  for (const [name, css] of bad) {
    it(name, () => expect(lintTemplateCss(css)).not.toEqual([]));
  }
});

describe('lintTemplateCss: what it allows', () => {
  const good = [
    '.a{color:var(--text-primary)}',
    '.a{border:var(--border-width) solid var(--panel-line)}',
    '.a{font-family:var(--font-display)}',
    '.a{transition:opacity var(--update-ms) var(--ease)}',
    '.a{animation:fs-pop var(--update-ms) var(--ease)}',
    '.a{transition:none;animation-duration:0s}',
    '.a{background:transparent;color:inherit}',
    '.a{border:0 none}',
    // A comment may mention a color and a class may be named like one.
    '/* the red team, #fff */ .red-team{padding:4px}',
    '.a{font-family:inherit}',
    // Local layout variables are fine.
    '.a{--score-size:300px;font-size:var(--score-size)}',
    '.a{--team-color:var(--away-color)}',
  ];
  for (const css of good) {
    it(css, () => expect(lintTemplateCss(css)).toEqual([]));
  }
});

describe('lintTemplateHtml', () => {
  it('checks inline styles too', () => {
    expect(lintTemplateHtml('<div style="color:#fff"></div>')).not.toEqual([]);
    expect(lintTemplateHtml('<div style="color:var(--text-primary)"></div>')).toEqual([]);
    expect(lintTemplateHtml('<div class="a"></div>')).toEqual([]);
  });
});
