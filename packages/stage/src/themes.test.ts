import { readdirSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveMotion } from './motion.ts';
import { ThemeConfig } from './theme.ts';

// Every theme folder in the repo must be a drop-in replacement for the others: the same tokens, a
// readable theme.json, fonts that exist and a motion package that resolves. A new look is a new
// folder, so this is the check that "switching themes is one setting" stays true.

const themesDir = path.resolve(__dirname, '../../../themes');
const names = readdirSync(themesDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const read = (name: string, file: string) => readFileSync(path.join(themesDir, name, file), 'utf8');
const tokensOf = (css: string) =>
  new Set([...css.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1] as string));

// What the templates and stage read and a theme must always define. A theme may add more.
const REQUIRED = [
  '--panel',
  '--panel-raised',
  '--panel-line',
  '--backdrop',
  '--plate',
  '--on-plate',
  '--neutral',
  '--text-primary',
  '--text-secondary',
  '--text-muted',
  '--accent',
  '--highlight',
  '--danger',
  '--font-display',
  '--font-body',
  '--font-numeral',
  '--weight-display',
  '--weight-body',
  '--tracking-display',
  '--tracking-label',
  '--radius',
  '--radius-small',
  '--border-width',
  '--rule-width',
];

describe('themes', () => {
  it('finds both shipped themes', () => {
    expect(names).toEqual(expect.arrayContaining(['studio-gray', 'extra-point']));
  });

  describe.each(names)('%s', (name) => {
    it('has a valid theme.json with a motion package that resolves cleanly', () => {
      const config = ThemeConfig.parse(JSON.parse(read(name, 'theme.json')));
      const problems: string[] = [];
      const motion = resolveMotion(config.motion, (_level, message) => problems.push(message));
      expect(problems).toEqual([]);
      expect(motion).not.toBeNull();
    });

    it('defines every token a template may read', () => {
      const tokens = tokensOf(read(name, 'theme.css'));
      expect(REQUIRED.filter((t) => !tokens.has(t))).toEqual([]);
    });

    it('serves every font it names from its own folder', () => {
      const css = read(name, 'theme.css');
      const files = [...css.matchAll(/url\('([^']+\.woff2)'\)/g)].map((m) => m[1] as string);
      expect(files.length).toBeGreaterThan(0);
      for (const file of files)
        expect(existsSync(path.join(themesDir, name, file)), file).toBe(true);
      expect(css).not.toMatch(/https?:\/\//);
    });

    it('has every picture its stylesheet points at', () => {
      const css = read(name, 'theme.css');
      const files = [...css.matchAll(/url\('([^']+\.(?:svg|png|jpe?g|webp))'\)/g)].map(
        (m) => m[1] as string,
      );
      for (const file of files)
        expect(existsSync(path.join(themesDir, name, file)), file).toBe(true);
    });

    it('has a show logo for the corner bug', () => {
      expect(existsSync(path.join(themesDir, name, 'assets/show-logo.svg'))).toBe(true);
    });

    it('uses no green, which would key out on air', () => {
      const css = read(name, 'theme.css');
      const colors = [...css.matchAll(/#([0-9a-f]{6})\b/gi)].map((m) => m[1] as string);
      for (const hex of colors) {
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
          number,
          number,
          number,
        ];
        expect(g > r + 60 && g > b + 60, `#${hex} reads as green`).toBe(false);
      }
      expect(css).not.toMatch(/box-shadow|text-shadow|drop-shadow|blur\(/);
      // The same goes for the pictures: a green floor would key out.
      const dir = path.join(themesDir, name, 'backgrounds');
      const art = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.svg')) : [];
      for (const file of art) {
        const svg = readFileSync(path.join(dir, file), 'utf8');
        for (const [, hex] of svg.matchAll(/#([0-9a-f]{6})\b/gi)) {
          const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex!.slice(i, i + 2), 16)) as [
            number,
            number,
            number,
          ];
          expect(g > r + 60 && g > b + 60, `${file}: #${hex} reads as green`).toBe(false);
        }
      }
    });
  });

  it('defines the same token set in every theme, so any can replace another', () => {
    const [first, ...rest] = names.map((n) => tokensOf(read(n, 'theme.css')));
    for (const other of rest) {
      for (const t of REQUIRED) expect(other.has(t) === first!.has(t), t).toBe(true);
    }
  });

  it('keeps the two shipped looks apart by setting alone', () => {
    const gray = ThemeConfig.parse(JSON.parse(read('studio-gray', 'theme.json')));
    const xp = ThemeConfig.parse(JSON.parse(read('extra-point', 'theme.json')));
    expect(gray.motion.package).toBe('clean');
    expect(xp.motion.package).toBe('tech-wipe');
    expect(read('extra-point', 'theme.css')).toContain('--show-tag');
    expect(read('studio-gray', 'theme.css')).not.toContain('--show-tag:');
  });
});
