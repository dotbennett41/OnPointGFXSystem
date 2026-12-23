import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import { assetsOf, cacheStatus } from './assets.ts';
import type { RundownEnv } from './env.ts';
import { galleryEntries, pickerOptions } from './picker.ts';
import { KIND_LIST } from './kinds.ts';
import { resolveItem } from './resolve.ts';

const env: RundownEnv = {
  season: SeasonData.parse(seasonJson),
  snapshot: Snapshot.parse(snapshotJson),
  timezone: 'America/Chicago',
  assetUrl: (p) => `../data/${p}`,
  showLogo: '../logo.svg',
  sports: {
    mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig },
    volleyball: { label: 'Volleyball', config: null },
  },
};
let n = 0;
const newId = () => `p${++n}`;
const labels = (q: string) => pickerOptions(env, q).map((o) => o.label);

describe('the picker', () => {
  it('with nothing typed it lists the plain choices, one per template and sport', () => {
    const all = labels('');
    expect(all).toContain('Standings · Men’s basketball'.replace('’', "'"));
    expect(all).toContain('Corner bug');
    expect(all).toContain('Lower third: name');
    // A sport with nothing in this week's data is not offered at all.
    expect(all.some((l) => l.includes('Volleyball'))).toBe(false);
    // The long list of one-per-stat leaders options shows only when someone searches for it.
    expect(all.some((l) => l.startsWith('Stat leaders · Men'))).toBe(false);
    expect(labels('stat leaders points').some((l) => l.includes('Points per game'))).toBe(true);
  });

  it('a sport filter keeps that sport and the options with no sport', () => {
    const only = pickerOptions(env, '', 30, 'mbb');
    expect(only.some((o) => o.sport === 'mbb')).toBe(true);
    expect(only.every((o) => o.sport === 'mbb' || o.sport === null)).toBe(true);
    expect(only.map((o) => o.label)).toContain('Corner bug');
    expect(pickerOptions(env, '', 30, 'volleyball').every((o) => o.sport !== 'mbb')).toBe(true);
    expect(pickerOptions(env, 'hale', 30, 'volleyball').some((o) => o.sport === 'mbb')).toBe(false);
  });

  it('every word has to match, so "standings basketball" is one option', () => {
    expect(labels('standings basketball')).toEqual(["Standings · Men's basketball"]);
    expect(labels('zzzz')).toEqual([]);
  });

  it('a name finds that player’s card', () => {
    const options = pickerOptions(env, 'player card hale');
    expect(options[0]!.label).toBe("Player card · Marcus Hale · Men's basketball");
    const item = options[0]!.make(newId);
    expect(item).toMatchObject({
      template: 'player-card',
      sport: 'mbb',
      params: { player: { id: 'wku-mbb-0012' }, which: 'season' },
    });
  });

  it('a team name finds its games, final ones as a score and coming ones as a preview', () => {
    const found = labels('liberty');
    expect(found.some((l) => l.startsWith('Final score · Liberty at Western Kentucky'))).toBe(true);
    // Stored as 2027-02-07T00:00:00Z: the night of February 6 for the show, as the graphic says.
    expect(found).toContain('Final score · Liberty at Western Kentucky · Sat, Feb 6');
    const next = pickerOptions(env, 'middle tennessee').find((o) =>
      o.label.startsWith('Matchup preview'),
    );
    expect(next).toBeDefined();
    expect(next!.make(newId).params).toEqual({ game: { id: 'mbb-2027-02-14-mtsu-wku' } });
  });

  it('a stat leaders option carries its category', () => {
    const option = pickerOptions(env, 'points per game').find(
      (o) => o.id === 'stat-leaders:mbb:ppg',
    )!;
    expect(option.make(newId).params).toMatchObject({ category: 'ppg', scope: 'team' });
  });

  it('every option makes an item the resolver can read, never a thrown error', () => {
    for (const option of pickerOptions(env, '', 200)) {
      const item = option.make(newId);
      expect(['ready', 'warning', 'blocked'], option.label).toContain(
        resolveItem(item, env).status,
      );
    }
    for (const q of ['hale', 'liberty', 'ppg']) {
      for (const option of pickerOptions(env, q, 200))
        expect(() => resolveItem(option.make(newId), env), option.label).not.toThrow();
    }
  });

  it('options for the same thing have different ids, so a list can key on them', () => {
    const ids = pickerOptions(env, '', 200).map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('assets', () => {
  it('finds the image files in a graphic’s data and nothing else', () => {
    expect(
      assetsOf({
        team: { logo: '../data/assets/logos/wku.svg', name: 'WKU' },
        rows: [{ photo: '/data/assets/headshots/a.webp?v=2' }, { note: 'a/b.png is not a url' }],
        inline: 'data:image/webp;base64,AAAA',
        site: 'https://example.com/a.png',
      }).sort(),
    ).toEqual([
      '../data/assets/logos/wku.svg',
      '/data/assets/headshots/a.webp?v=2',
      'https://example.com/a.png',
    ]);
  });

  it('says which files this browser does not have yet', async () => {
    const have = new Set(['http://x/data/a.png']);
    const status = await cacheStatus(
      ['../data/a.png', '../data/b.png'],
      async (url) => have.has(url),
      'http://x/control/',
    );
    expect(status).toEqual({ total: 2, missing: ['../data/b.png'] });
  });
});

describe('the Add a graphic gallery', () => {
  it('has exactly one card for each kind of graphic, whatever the sports', () => {
    const cards = galleryEntries(env);
    const templates = cards.map((c) => c.template);
    expect(new Set(templates).size).toBe(templates.length);
    expect(templates).toEqual(KIND_LIST.map((k) => k.template));
    // No "men's" or "women's" versions of the same card.
    expect(
      cards.map((c) => c.label).filter((l) => /basketball|football|volleyball/i.test(l)),
    ).toEqual([]);
  });

  it('adds the kind with the preferred sport when it fits, else the first sport with data', () => {
    const standings = (sport: 'mbb' | 'volleyball' | null) =>
      galleryEntries(env, sport).find((c) => c.template === 'standings')!;
    expect(standings(null).make(newId).sport).toBe('mbb');
    // Volleyball has nothing in this week's data, so it is not chosen.
    expect(standings('volleyball').make(newId).sport).toBe('mbb');
    // A kind with no sport has none.
    expect(
      galleryEntries(env)
        .find((c) => c.template === 'corner-bug')!
        .make(newId).sport,
    ).toBeNull();
  });

  it('every card can be drawn: the text kinds carry example words in their preview only', () => {
    // (The fixture has no team leaders, so the kinds that start from the top player cannot be drawn
    // here; real data can.)
    const needLeaders = ['stat-leaders', 'player-card', 'head-to-head'];
    for (const card of galleryEntries(env).filter((c) => !needLeaders.includes(c.template))) {
      expect(resolveItem(card.preview, env).graphic, card.template).not.toBeNull();
    }
    const lower = galleryEntries(env).find((c) => c.template === 'lower-third-name')!;
    expect(lower.make(newId).text).toEqual({});
  });
});
