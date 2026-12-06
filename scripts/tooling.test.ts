import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { publishable } from './publish-filter.ts';

// Proves the test runner works in CI.
describe('tooling', () => {
  it('runs tests', () => {
    expect(1 + 1).toBe(2);
  });
});

describe('what the site publishes from the data folder', () => {
  const data = path.resolve('data');
  it('includes cutouts, logos and snapshots, but not the photos as downloaded or .git', () => {
    expect(publishable(data, path.join(data, 'assets/headshots/wku-mbb-1.webp'))).toBe(true);
    expect(publishable(data, path.join(data, 'assets/logos/wku.png'))).toBe(true);
    expect(publishable(data, path.join(data, 'snapshots/2026-W49.json'))).toBe(true);
    expect(publishable(data, data)).toBe(true);
    expect(publishable(data, path.join(data, 'originals'))).toBe(false);
    expect(publishable(data, path.join(data, 'originals/headshots/wku-mbb-1.png'))).toBe(false);
    expect(publishable(data, path.join(data, '.git/config'))).toBe(false);
  });
});
