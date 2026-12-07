import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot, type OverrideEntry } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { newItem } from '../rundown/item.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { resolveItem } from '../rundown/resolve.ts';
import { memoryBackend, openStore } from '../state/index.ts';
import {
  activeOverrides,
  applyAll,
  checkOverride,
  cropPhoto,
  cutoutRect,
  exportPermanent,
  hasBackground,
  makeAssetUrl,
  playerBox,
  pruneOldWeeks,
  removeOverride,
  setOverride,
  type PhotoDeps,
} from './index.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const WEEK = '2027-W06';

const entry = (
  path: string,
  value: unknown,
  scope: OverrideEntry['scope'] = 'permanent',
  week: string | null = null,
): OverrideEntry => ({ path, value, scope, week });

describe('applying overrides to the data', () => {
  it('changes season and snapshot entities, and leaves the originals alone', () => {
    const out = applyAll(
      season,
      snapshot,
      [
        entry('players.wku-mbb-0012.displayName', 'Marc Hale'),
        entry('games.mbb-2027-02-07-wku-lib.venue', 'Somewhere else'),
      ],
      WEEK,
    );
    expect(out.season.players['wku-mbb-0012']!.displayName).toBe('Marc Hale');
    expect(out.snapshot.games['mbb-2027-02-07-wku-lib']!.venue).toBe('Somewhere else');
    expect(season.players['wku-mbb-0012']!.displayName).toBe('Marcus Hale');
    expect(out.applied).toBe(2);
    expect(out.skipped).toEqual([]);
  });

  it('this-week edits apply only in their week', () => {
    const edit = entry('players.wku-mbb-0012.hometown', 'Lagos', 'week', WEEK);
    expect(applyAll(season, snapshot, [edit], WEEK).season.players['wku-mbb-0012']!.hometown).toBe(
      'Lagos',
    );
    expect(
      applyAll(season, snapshot, [edit], '2027-W07').season.players['wku-mbb-0012']!.hometown,
    ).not.toBe('Lagos');
  });

  it('says which edits did not apply and why, and does not count them', () => {
    const out = applyAll(
      season,
      snapshot,
      [
        entry('players.nobody.displayName', 'x'),
        entry('standings.0.rows', []),
        entry('__proto__.polluted', true),
      ],
      WEEK,
    );
    expect(out.applied).toBe(0);
    expect(out.skipped.map((s) => s.path).sort()).toEqual([
      '__proto__.polluted',
      'players.nobody.displayName',
      'standings.0.rows',
    ]);
    expect(out.skipped.find((s) => s.path === 'standings.0.rows')!.reason).toMatch(
      /cannot be overridden/,
    );
  });
});

describe('checking an edit before it is saved', () => {
  it('accepts a valid value, null where the field may be missing, and refuses the rest', () => {
    expect(checkOverride(season, snapshot, entry('players.wku-mbb-0012.displayName', 'A'))).toEqual(
      {
        ok: true,
      },
    );
    expect(checkOverride(season, snapshot, entry('players.wku-mbb-0012.hometown', null))).toEqual({
      ok: true,
    });
    const noName = checkOverride(season, snapshot, entry('players.wku-mbb-0012.displayName', null));
    expect(noName.ok).toBe(false);
    const number = checkOverride(season, snapshot, entry('players.wku-mbb-0012.displayName', 5));
    expect(number).toMatchObject({ ok: false });
    expect(checkOverride(season, snapshot, entry('players.zz.displayName', 'x'))).toEqual({
      ok: false,
      error: 'That field does not exist.',
    });
    expect(checkOverride(season, snapshot, entry('records.0.x', 1))).toEqual({
      ok: false,
      error: '“records” cannot be overridden.',
    });
  });
});

describe('the override list in the state', () => {
  const open = () => openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });

  it('a second edit to the same field and scope replaces the first', async () => {
    const store = await open();
    setOverride(store, { path: 'players.a.displayName', value: 'One', scope: 'permanent' }, WEEK);
    setOverride(store, { path: 'players.a.displayName', value: 'Two', scope: 'permanent' }, WEEK);
    setOverride(store, { path: 'players.a.displayName', value: 'Week', scope: 'week' }, WEEK);
    expect(store.get().overrides).toEqual([
      { path: 'players.a.displayName', value: 'Two', scope: 'permanent', week: null },
      { path: 'players.a.displayName', value: 'Week', scope: 'week', week: WEEK },
    ]);
  });

  it('removes one scope without touching the other', async () => {
    const store = await open();
    setOverride(store, { path: 'p', value: 1, scope: 'permanent' }, WEEK);
    setOverride(store, { path: 'p', value: 2, scope: 'week' }, WEEK);
    expect(removeOverride(store, 'p', 'week', WEEK)).toBe(true);
    expect(removeOverride(store, 'p', 'week', WEEK)).toBe(false);
    expect(store.get().overrides.map((e) => e.scope)).toEqual(['permanent']);
  });

  it('prunes other weeks only', async () => {
    const store = await open();
    setOverride(store, { path: 'a', value: 1, scope: 'week' }, '2027-W05');
    setOverride(store, { path: 'b', value: 1, scope: 'week' }, WEEK);
    setOverride(store, { path: 'c', value: 1, scope: 'permanent' }, WEEK);
    expect(pruneOldWeeks(store, WEEK)).toBe(1);
    expect(activeOverrides(store.get().overrides, WEEK).map((e) => e.path)).toEqual(['b', 'c']);
  });
});

describe('overrides reach the graphics', () => {
  const baseEnv = (s: SeasonData, n: Snapshot): RundownEnv => ({
    season: s,
    snapshot: n,
    timezone: 'America/Chicago',
    assetUrl: makeAssetUrl('/data/'),
    showLogo: '/logo.svg',
    sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
  });
  const line = (playerId: string) => ({
    subject: { kind: 'player' as const, id: playerId },
    sport: 'mbb' as const,
    scope: 'season' as const,
    gameId: null,
    stats: { ppg: 18.4 },
    prov: { source: 'fixture', fetchedAt: '2027-02-12T10:00:00Z' },
  });
  const withStats = { ...snapshot, stats: [...snapshot.stats, line('wku-mbb-0012')] };
  const card = newItem('c1', 'player-card', 'mbb', {
    player: { id: 'wku-mbb-0012' },
    which: 'season',
    count: null,
  });

  it('a corrected name is the name on the card', () => {
    const before = resolveItem(card, baseEnv(season, withStats));
    expect(before.graphic?.data).toMatchObject({ player: { name: 'Marcus Hale' } });
    const out = applyAll(
      season,
      withStats,
      [entry('players.wku-mbb-0012.displayName', 'Marc Hale')],
      WEEK,
    );
    const after = resolveItem(card, baseEnv(out.season, out.snapshot));
    expect(after.graphic?.data).toMatchObject({ player: { name: 'Marc Hale' } });
    expect(after.title).toBe('Marc Hale (season)');
  });

  it('a photo kept in the state is drawn as it is, not as a path under /data/', () => {
    const photo = 'data:image/webp;base64,AAAA';
    const out = applyAll(
      season,
      withStats,
      [entry('players.wku-mbb-0012.headshot.cutout', photo)],
      WEEK,
    );
    const r = resolveItem(card, baseEnv(out.season, out.snapshot));
    expect(r.graphic?.data).toMatchObject({ player: { headshot: photo } });
    expect(makeAssetUrl('/data/')('assets/logos/wku.svg')).toBe('/data/assets/logos/wku.svg');
  });

  it('a photo for a home player stops being a "no photo" warning', () => {
    // null is "show as missing": the fixture player has a photo, so take it away first.
    const none = applyAll(
      season,
      withStats,
      [entry('players.wku-mbb-0012.headshot.cutout', null)],
      WEEK,
    );
    const gap = resolveItem(card, baseEnv(none.season, none.snapshot));
    expect(gap.reasons.map((x) => x.text)).toContain('Marcus Hale has no photo');
    const out = applyAll(
      season,
      withStats,
      [entry('players.wku-mbb-0012.headshot.cutout', 'data:image/webp;base64,AAAA')],
      WEEK,
    );
    const fixed = resolveItem(card, baseEnv(out.season, out.snapshot));
    expect(fixed.reasons.map((x) => x.text)).not.toContain('Marcus Hale has no photo');
  });
});

describe('exporting permanent overrides', () => {
  it('writes the config/overrides.json format, sorted by path, permanent entries only', () => {
    const { json, photos } = exportPermanent([
      entry('players.b.hometown', 'B'),
      entry('players.a.displayName', 'A'),
      entry('players.a.hometown', 'week only', 'week', WEEK),
    ]);
    expect(photos).toEqual([]);
    expect(JSON.parse(json)).toEqual({
      version: 1,
      entries: [
        { path: 'players.a.displayName', value: 'A', scope: 'permanent', week: null },
        { path: 'players.b.hometown', value: 'B', scope: 'permanent', week: null },
      ],
    });
    expect(json.endsWith('\n')).toBe(true);
  });

  it('a photo leaves the JSON and comes out as a file named for the player', () => {
    const bytes = new Uint8Array([1, 2, 3, 250]);
    const url = `data:image/webp;base64,${btoa(String.fromCharCode(...bytes))}`;
    const { json, photos } = exportPermanent([
      entry('players.wku-mbb-0012.headshot.cutout', url),
      entry('players.wku-mbb-0012.displayName', 'Marc Hale'),
    ]);
    expect(JSON.parse(json).entries).toHaveLength(1);
    expect(photos).toHaveLength(1);
    expect(photos[0]).toMatchObject({
      fileName: 'wku-mbb-0012.webp',
      mime: 'image/webp',
      path: 'players.wku-mbb-0012.headshot.cutout',
    });
    expect([...photos[0]!.bytes]).toEqual([1, 2, 3, 250]);
  });
});

describe('cropping a photo the way season setup does', () => {
  /** An image of `w` x `h` with a solid rectangle at (x, y, rw, rh), the rest see-through. */
  const picture = (w: number, h: number, x: number, y: number, rw: number, rh: number) => {
    const alpha = new Uint8ClampedArray(w * h);
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) alpha[j * w + i] = 255;
    return alpha;
  };

  it('finds the person: the box around solid pixels, ignoring faint ones', () => {
    const alpha = picture(100, 80, 20, 10, 40, 60);
    alpha[0] = 15; // below the threshold
    expect(playerBox(alpha, 100, 80)).toEqual({ left: 20, top: 10, right: 60, bottom: 70 });
    expect(playerBox(new Uint8ClampedArray(100 * 80), 100, 80)).toBeNull();
  });

  it('crops from the top of the person, as wide as the person, 3 tall for every 4 wide', () => {
    expect(cutoutRect({ left: 20, top: 10, right: 60, bottom: 70 })).toEqual({
      sx: 20,
      sy: 10,
      sw: 40,
      sh: 30,
    });
  });

  it('knows a flat photo from a cutout', () => {
    expect(hasBackground(new Uint8ClampedArray(1000).fill(255))).toBe(true);
    expect(hasBackground(picture(100, 80, 20, 10, 40, 60))).toBe(false);
  });

  it('crops a decoded photo and reports whether it has a background', async () => {
    const alpha = picture(100, 80, 20, 10, 40, 60);
    let drawn: unknown = null;
    const deps: PhotoDeps = {
      decode: async () => ({
        width: 100,
        height: 80,
        alpha: () => alpha,
        render: async (rect) => {
          drawn = rect;
          return 'data:image/webp;base64,QQ==';
        },
      }),
    };
    const result = await cropPhoto(new Blob(['x']), deps);
    expect(result).toEqual({ dataUrl: 'data:image/webp;base64,QQ==', hasBackground: false });
    expect(drawn).toEqual({ sx: 20, sy: 10, sw: 40, sh: 30 });
    const empty: PhotoDeps = {
      decode: async () => ({
        width: 10,
        height: 10,
        alpha: () => new Uint8ClampedArray(100),
        render: async () => '',
      }),
    };
    await expect(cropPhoto(new Blob(['x']), empty)).rejects.toThrow('That picture is empty.');
  });
});
