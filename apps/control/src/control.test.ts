import { readFileSync } from 'node:fs';
import { createControlLink, createMemoryHub, createOutputLink } from '@extra-point/messaging';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createController, type KeyLike } from './controller.ts';
import { DataError, loadData, logoUrls, type LoadedData } from './data.ts';
import { listGames } from './games.ts';

const fixture = (name: string) => JSON.parse(readFileSync(`fixtures/${name}`, 'utf8'));
const season = fixture('season-basic.json');
const snapshot = fixture('snapshot-basic.json');
const manifest = {
  schemaVersion: 1,
  generatedAt: '2027-02-12T10:04:12Z',
  week: '2027-W06',
  snapshot: 'snapshots/2027-W06.json',
  report: 'reports/2027-W06.json',
  seasonData: 'season/2026-27.json',
  errors: 0,
  warnings: 1,
};

/** A fake data folder. A missing key is a 404. */
function site(files: Record<string, unknown>, fail = false): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    if (fail) throw new TypeError('network down');
    const path = new URL(String(input instanceof Request ? input.url : input)).pathname.replace(
      '/site/data/',
      '',
    );
    const body = files[path];
    return body === undefined
      ? new Response('', { status: 404 })
      : new Response(typeof body === 'string' ? body : JSON.stringify(body));
  }) as typeof fetch;
}
const FILES = {
  'latest.json': manifest,
  'snapshots/2027-W06.json': snapshot,
  'season/2026-27.json': season,
  'last-run.json': {
    ranAt: '2027-02-12T10:05:00Z',
    ok: true,
    week: '2027-W06',
    errors: 0,
    warnings: 1,
    message: 'ok',
  },
};
const load = (files: Record<string, unknown> = FILES, fail = false) =>
  loadData({
    dataBase: '../data',
    pageUrl: 'https://host.test/site/control/',
    configUrl: '../config/scope.json',
    fetchImpl: site({ ...files, '../config/scope.json': undefined }, fail),
  });

describe('loadData', () => {
  it('reads the pointer, the snapshot, the season data and the last run', async () => {
    const data = await load();
    expect(data.snapshot.meta.week).toBe('2027-W06');
    expect(Object.keys(data.season.teams)).toContain('wku');
    expect(data.lastRun?.ok).toBe(true);
    expect(data.urls).toEqual(
      expect.arrayContaining([
        'https://host.test/site/data/latest.json',
        'https://host.test/site/data/snapshots/2027-W06.json',
        'https://host.test/site/data/season/2026-27.json',
      ]),
    );
  });
  it('marks sample data as demo, and real data as not', async () => {
    expect((await load()).demo).toBe(true);
    const real = structuredClone(snapshot);
    real.meta.sources = [{ name: 'espn', ok: true }];
    real.meta.seasonDataVersion = '2026-27-r1';
    const realSeason = structuredClone(season);
    realSeason.meta.version = '2026-27-r1';
    expect(
      (await load({ ...FILES, 'snapshots/2027-W06.json': real, 'season/2026-27.json': realSeason }))
        .demo,
    ).toBe(false);
  });
  it('carries on when last-run.json is missing', async () => {
    const rest: Record<string, unknown> = { ...FILES };
    delete rest['last-run.json'];
    expect((await load(rest)).lastRun).toBeNull();
  });
  it('says what is wrong in plain words', async () => {
    await expect(load({})).rejects.toThrow(/latest-data pointer.*missing \(HTTP 404\)/);
    await expect(load(FILES, true)).rejects.toThrow(DataError);
    await expect(load({ ...FILES, 'latest.json': 'not json' })).rejects.toThrow(/not valid JSON/);
    await expect(load({ ...FILES, 'snapshots/2027-W06.json': { meta: {} } })).rejects.toThrow(
      /snapshot.*expected format/i,
    );
  });
  it('lists every logo once', async () => {
    const urls = logoUrls((await load()).season, (p) => `../data/${p}`);
    expect(urls).toContain('../data/assets/logos/wku.svg');
    expect(new Set(urls).size).toBe(urls.length);
  });
});

describe('listGames', () => {
  it('puts played games newest first and upcoming ones soonest first, with readable titles', async () => {
    const { snapshot: s, season: se } = await load();
    const groups = listGames(s, se, { timezone: 'America/New_York', homeTeamOnly: false });
    expect(groups.played.map((r) => r.game.id)).toEqual([
      'mbb-2027-02-09-lib-mtsu',
      'mbb-2027-02-07-wku-lib',
    ]);
    expect(groups.upcoming.map((r) => r.game.id)).toEqual([
      'mbb-2027-02-10-wku-lat',
      'mbb-2027-02-14-mtsu-wku',
    ]);
    const first = groups.played[1];
    expect(first?.title).toMatch(/^\w+ \d+ at \w+ \d+$/);
    expect(first?.detail).toMatch(/^Final · /);
    expect(groups.upcoming[1]?.detail).toMatch(/^Scheduled · .* · \d+:\d\d [AP]M/);
  });
  it('can show only the home team’s games', async () => {
    const { snapshot: s, season: se } = await load();
    const groups = listGames(s, se, { timezone: 'America/New_York', homeTeamOnly: true });
    expect(groups.played.map((r) => r.game.id)).toEqual(['mbb-2027-02-07-wku-lib']);
    expect(groups.upcoming.every((r) => r.involvesHome)).toBe(true);
  });
  it('labels each game with its sport and lists the sports it has, so men’s and women’s are never mixed up', async () => {
    const { snapshot: s, season: se } = await load();
    const both = structuredClone(s);
    const womens = structuredClone(both.games['mbb-2027-02-07-wku-lib']!);
    womens.id = 'wbb-2027-02-07-wku-lib';
    womens.sport = 'wbb';
    both.games[womens.id] = womens;

    const all = listGames(both, se, { timezone: 'UTC', homeTeamOnly: true });
    expect(all.sports).toEqual(['mbb', 'wbb']);
    const labels = all.played.map((r) => [r.game.sport, r.sportLabel]);
    expect(labels).toContainEqual(['mbb', "Men's basketball"]);
    expect(labels).toContainEqual(['wbb', "Women's basketball"]);

    const only = listGames(both, se, { timezone: 'UTC', homeTeamOnly: true, sport: 'wbb' });
    expect(only.played.map((r) => r.game.id)).toEqual(['wbb-2027-02-07-wku-lib']);
    expect(only.upcoming).toEqual([]);
    // The picker still offers both while one is chosen.
    expect(only.sports).toEqual(['mbb', 'wbb']);
  });
  it('skips, and counts, a game whose team is not in the season data', async () => {
    const { snapshot: s, season: se } = await load();
    const trimmed = structuredClone(se);
    delete trimmed.teams['latech'];
    const groups = listGames(s, trimmed, { timezone: 'America/New_York', homeTeamOnly: false });
    expect(groups.skipped).toBe(1);
  });
  it('limits each list', async () => {
    const { snapshot: s, season: se } = await load();
    const groups = listGames(s, se, { timezone: 'UTC', homeTeamOnly: false, limit: 1 });
    expect(groups.played).toHaveLength(1);
  });
});

describe('controller', () => {
  let data: LoadedData;
  let calls: string[];
  let control: ReturnType<typeof createControlLink>;
  let ctl: ReturnType<typeof createController>;
  const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
    key: k,
    shiftKey: false,
    target: { tagName: 'BODY' },
    ...extra,
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    data = await load();
    const hub = createMemoryHub();
    control = createControlLink({ transport: hub.connect() });
    calls = [];
    createOutputLink({
      transport: hub.connect(),
      handlers: {
        take: (layer, g, o) => calls.push(`take ${layer} ${g.id}${o.animate ? '' : ' still'}`),
        update: (layer, id) => calls.push(`update ${layer} ${id}`),
        clear: (layer) => calls.push(`clear ${layer}`),
        panic: () => calls.push('panic'),
      },
    });
    ctl = createController(control, data);
    await vi.advanceTimersByTimeAsync(0);
    calls.length = 0;
  });
  afterEach(() => vi.useRealTimers());
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('refuses to take with no game picked, and says so', async () => {
    expect(ctl.take()).toBe(false);
    expect(ctl.getState().message).toEqual({ kind: 'error', text: 'Pick a game first.' });
    await settle();
    expect(calls).toEqual([]);
  });

  it('takes the picked game as a full-screen final score, bound to that game', async () => {
    ctl.set({ gameId: 'mbb-2027-02-07-wku-lib', headline: ' Week 6 results ' });
    expect(ctl.take()).toBe(true);
    await settle();
    expect(calls).toEqual(['take full final-score:mbb-2027-02-07-wku-lib']);
    const onAir = control.state().layers.full;
    const shown = onAir?.data as { headline: string; home: { logo: string } };
    expect(shown.headline).toBe('Week 6 results');
    // Logos are paths both pages resolve the same way.
    expect(shown.home.logo).toBe('../data/assets/logos/wku.svg');
    expect(ctl.getState().message?.text).toBe('Taken: Final score with headline “Week 6 results”');
  });

  it('updates in place with the same id, and refuses when it is not on air', async () => {
    ctl.set({ gameId: 'mbb-2027-02-07-wku-lib' });
    expect(ctl.update()).toBe(false);
    expect(ctl.getState().message?.text).toMatch(/not on air/);
    ctl.take();
    ctl.set({ headline: 'Corrected' });
    expect(ctl.update()).toBe(true);
    await settle();
    expect(calls).toEqual([
      'take full final-score:mbb-2027-02-07-wku-lib',
      'update full final-score:mbb-2027-02-07-wku-lib',
    ]);
  });

  it('refuses to update a different game than the one on air', () => {
    ctl.set({ gameId: 'mbb-2027-02-07-wku-lib' });
    ctl.take();
    ctl.set({ gameId: 'mbb-2027-02-09-lib-mtsu' });
    expect(ctl.update()).toBe(false);
  });

  it('takes a lower third and needs a name', async () => {
    ctl.set({ armed: 'lower' });
    expect(ctl.take()).toBe(false);
    expect(ctl.getState().message?.text).toBe('Type a name first.');
    ctl.set({ name: 'Sam Rivera', title: 'Play-by-play' });
    expect(ctl.take()).toBe(true);
    await settle();
    expect(calls).toEqual(['take lower lower-third-name']);
  });

  describe('keys', () => {
    beforeEach(() => ctl.set({ gameId: 'mbb-2027-02-07-wku-lib' }));

    it('Enter takes, U updates, Esc clears the last-taken layer', async () => {
      expect(ctl.handleKey(key('Enter'))).toBe(true);
      expect(ctl.handleKey(key('u'))).toBe(true);
      ctl.set({ armed: 'lower', name: 'Sam Rivera' });
      ctl.handleKey(key('Enter'));
      expect(ctl.getState().lastLayer).toBe('lower');
      ctl.handleKey(key('Escape'));
      expect(ctl.getState().lastLayer).toBeNull();
      await settle();
      expect(calls).toEqual([
        'take full final-score:mbb-2027-02-07-wku-lib',
        'update full final-score:mbb-2027-02-07-wku-lib',
        'take lower lower-third-name',
        'clear lower',
      ]);
    });

    it('Esc with nothing taken says so instead of clearing anything', async () => {
      expect(ctl.handleKey(key('Escape'))).toBe(true);
      expect(ctl.getState().message?.kind).toBe('error');
      await settle();
      expect(calls).toEqual([]);
    });

    it('Shift+Esc cuts everything, even from inside a text box', async () => {
      ctl.take();
      const typing = { tagName: 'INPUT' };
      expect(ctl.handleKey(key('Escape', { shiftKey: true, target: typing }))).toBe(true);
      await settle();
      expect(calls.at(-1)).toBe('panic');
      expect(ctl.getState().lastLayer).toBeNull();
    });

    it('does nothing for Enter, U or Esc while typing in a field', async () => {
      for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
        const target = { tagName };
        expect(ctl.handleKey(key('Enter', { target }))).toBe(false);
        expect(ctl.handleKey(key('u', { target }))).toBe(false);
        expect(ctl.handleKey(key('Escape', { target }))).toBe(false);
      }
      expect(ctl.handleKey(key('Enter', { target: { isContentEditable: true } }))).toBe(false);
      await settle();
      expect(calls).toEqual([]);
    });

    it('ignores a held key, and any key with a modifier', async () => {
      expect(ctl.handleKey(key('Enter', { repeat: true }))).toBe(false);
      expect(ctl.handleKey(key('Enter', { ctrlKey: true }))).toBe(false);
      expect(ctl.handleKey(key('u', { metaKey: true }))).toBe(false);
      expect(ctl.handleKey(key('x'))).toBe(false);
      await settle();
      expect(calls).toEqual([]);
    });
  });

  it('still clears and cuts with no data loaded, but takes nothing from a game', async () => {
    const bare = createController(control, null);
    bare.set({ gameId: 'mbb-2027-02-07-wku-lib' });
    expect(bare.take()).toBe(false);
    expect(bare.getState().message?.text).toMatch(/No data is loaded/);
    bare.clear('full');
    bare.panic();
    await settle();
    expect(calls).toEqual(['clear full', 'panic']);
    // A lower third is typed by hand and needs no data.
    bare.set({ armed: 'lower', name: 'Sam Rivera' });
    expect(bare.take()).toBe(true);
  });

  it('tells subscribers whenever the state changes', () => {
    const seen: string[] = [];
    const off = ctl.subscribe(() => seen.push(ctl.getState().headline));
    ctl.set({ headline: 'A' });
    ctl.set({ headline: 'B' });
    off();
    ctl.set({ headline: 'C' });
    expect(seen).toEqual(['A', 'B']);
  });

  it('says so when the output is not connected', () => {
    const closed = createControlLink({
      transport: {
        status: 'closed',
        send: () => false,
        onMessage: () => () => {},
        onStatus: () => () => {},
        close() {},
      },
    });
    const offline = createController(closed, data);
    offline.set({ gameId: 'mbb-2027-02-07-wku-lib' });
    expect(offline.take()).toBe(false);
    expect(offline.getState().message?.text).toMatch(/not connected/);
    expect(offline.getState().lastLayer).toBeNull();
  });
});
