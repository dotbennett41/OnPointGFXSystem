import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The Push moves keep the title block still when both full-screen graphics put it in the same place,
// and roll the title text from one to the next. If one template starts its block somewhere else, a
// push between them shows two rules for a moment. So the nine full-screen templates share one
// position: 110px in from the sides and 64px down from the top.

const FULL_SCREEN: Record<string, { x: string; y: string }> = {
  'around-the-conference': { x: '--ac-inset-x', y: '--ac-inset-y' },
  'final-score': { x: '--fs-inset-x', y: '--fs-inset-y' },
  'full-screen-text': { x: '--ft-inset-x', y: '--ft-inset-y' },
  'head-to-head': { x: '--h2h-inset-x', y: '--h2h-inset-y' },
  'matchup-preview': { x: '--mp-inset-x', y: '--mp-inset-y' },
  'player-card': { x: '--pc-inset-x', y: '--pc-inset-top' },
  standings: { x: '--st-inset-x', y: '--st-inset-y' },
  'stat-leaders': { x: '--sl-inset-x', y: '--sl-inset-y' },
  'upcoming-schedule': { x: '--us-inset-x', y: '--us-inset-y' },
};

const here = path.dirname(fileURLToPath(import.meta.url));
const valueOf = (css: string, name: string) => new RegExp(`${name}:\\s*([0-9]+px);`).exec(css)?.[1];

describe('the title block sits in the same place on every full-screen template', () => {
  for (const [template, names] of Object.entries(FULL_SCREEN)) {
    it(template, () => {
      const css = readFileSync(path.join(here, template, 'template.css'), 'utf8');
      expect(valueOf(css, names.x)).toBe('110px');
      expect(valueOf(css, names.y)).toBe('64px');
    });
  }
});
