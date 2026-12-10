import { DEFAULT_THEME } from '@extra-point/stage';
import { describe, expect, it } from 'vitest';
import { CONTROL_DEFAULT_THEME, themeFromSearch } from './theme-setting.ts';
import { outputUrl } from './app.tsx';
import { outputStaticUrl } from './screens/thumb.tsx';

// One setting picks the look: ?theme= on the control page. The previews, the output links to copy
// into OBS and the show logo all follow it, so what a producer sees is what goes to air.

describe('the theme setting', () => {
  it('carries into the output links', () => {
    const shared = new URLSearchParams('bridge=auto&theme=extra-point');
    const url = new URL(outputUrl('transparent', shared, 'http://pc/control/'));
    expect(url.searchParams.get('theme')).toBe('extra-point');
    expect(url.searchParams.get('bridge')).toBe('auto');
  });

  it('is left out when the page has none, so the output uses its default', () => {
    const url = new URL(outputUrl('key', new URLSearchParams('bridge=auto'), 'http://pc/control/'));
    expect(url.searchParams.has('theme')).toBe(false);
  });

  it('carries into the preview pictures', () => {
    const url = new URL(outputStaticUrl('http://pc/control/?theme=extra-point&bridge=auto'));
    expect(url.pathname).toBe('/output/');
    expect(url.searchParams.get('static')).toBe('1');
    expect(url.searchParams.get('theme')).toBe('extra-point');
  });

  it('leaves previews on the default theme when the page names none', () => {
    const url = new URL(outputStaticUrl('http://pc/control/'));
    expect(url.searchParams.has('theme')).toBe(false);
  });

  it('defaults to the same theme as the output page, and refuses a name that is not a folder', () => {
    expect(CONTROL_DEFAULT_THEME).toBe(DEFAULT_THEME);
    expect(themeFromSearch('')).toBe(DEFAULT_THEME);
    expect(themeFromSearch('?theme=studio-gray')).toBe('studio-gray');
    expect(themeFromSearch('?theme=../../etc')).toBe(DEFAULT_THEME);
  });
});
