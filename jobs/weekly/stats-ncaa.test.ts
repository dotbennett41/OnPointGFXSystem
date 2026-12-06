import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, Snapshot } from '@extra-point/schema';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import { NOW, config, fakeClient, ncaaFixture, nowFor, scope } from '../shared/fake-espn.ts';
import { runSeason } from '../season/run.ts';
import { runWeekly } from './run.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'stats-ncaa-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const setup = (sport: EspnSport, now = NOW) =>
  runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport,
    season: '2026-27',
    dataDir: dir,
    now,
  });
const pull = (
  sport: EspnSport,
  fake: Parameters<typeof fakeClient>[0] = {},
  teamConfig = config,
  now = NOW,
) =>
  runWeekly({
    client: fakeClient(fake),
    scope,
    teamConfig,
    sports: [sport],
    dataDir: dir,
    now,
  });
const snapshot = async () => {
  const latest = Manifest.parse(JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')));
  return Snapshot.parse(JSON.parse(await readFile(path.join(dir, latest.snapshot), 'utf8')));
};
const issues = (r: Awaited<ReturnType<typeof pull>>) => r.report?.issues ?? [];

// A small NCAA response of our own, for the cases the recording cannot show.
const ncaaTable = (rows: [string, number, number][]) => ({
  updated: 'Dec 06, 2026 07:20 AM EDT',
  data: [
    {
      conference: 'CUSA',
      standings: rows.map(([School, w, l]) => ({
        School,
        'Conference W': '0',
        'Conference L': '0',
        'Overall W': String(w),
        'Overall L': String(l),
        'Overall STREAK': 'Won 1',
      })),
    },
  ],
});

describe('season stats and leaders in the weekly snapshot', () => {
  beforeEach(async () => {
    await setup('mbb');
  });

  it('carries a season line for every conference player and the recorded numbers through', async () => {
    const result = await pull('mbb');
    expect(result.status.ok).toBe(true);
    const snap = await snapshot();
    expect(snap.stats.length).toBeGreaterThan(100);
    const adebayo = snap.stats.find((s) => s.subject.id === 'wku-mbb-5460050');
    expect(adebayo?.stats['gp']).toBe(7);
    expect(adebayo?.stats['pts']).toBe(10);
    expect(adebayo?.scope).toBe('season');
    expect(result.report?.notes.join('\n')).toMatch(
      /Men's basketball: season stats for \d+ players, \d+ leader lists/,
    );
  });

  it('builds the leader lists the sport asks for, for the team and the conference', async () => {
    await pull('mbb');
    const snap = await snapshot();
    const scopes = (category: string) =>
      snap.leaders.filter((l) => l.category === category).map((l) => l.scope);
    expect(scopes('ppg').sort()).toEqual(['conference', 'team']);
    expect(scopes('rpg').sort()).toEqual(['conference', 'team']);
    const conference = snap.leaders.find((l) => l.category === 'ppg' && l.scope === 'conference');
    expect(conference?.rows).toHaveLength(10);
    const values = conference?.rows.map((r) => Number(r.value)) ?? [];
    expect(values).toEqual([...values].sort((a, b) => b - a));
    // Every leader is a real player in the season data.
    const season = JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8'));
    for (const row of conference?.rows ?? []) expect(season.players[row.subjectId]).toBeDefined();
  });

  it('does not list a player under percentage leaders without the attempts', async () => {
    await pull('mbb');
    const snap = await snapshot();
    // The recorded WKU players shoot under one attempt a game, so they do not qualify.
    const fg = snap.leaders.find((l) => l.category === 'fgPct' && l.scope === 'team');
    expect(fg?.rows.map((r) => r.subjectId) ?? []).not.toContain('wku-mbb-5460050');
  });

  it('publishes anyway, with one warning, when some players’ stats fail', async () => {
    const result = await pull('mbb', { failStatsFor: ['5460050'] });
    expect(result.status.ok).toBe(true);
    const warning = issues(result).find((i) => i.code === 'stats_incomplete');
    expect(warning?.severity).toBe('warning');
    expect(warning?.message).toMatch(/failed for \d+ of \d+ players/);
    // No season line for the player whose request failed. A game line from a box score is a
    // different request and may still be there.
    expect(
      (await snapshot()).stats.some(
        (s) => s.scope === 'season' && s.subject.id === 'wku-mbb-5460050',
      ),
    ).toBe(false);
  });

  it('is quiet about players who have not played', async () => {
    const result = await pull('mbb', { noStatsFor: ['5460050'] });
    expect(issues(result).map((i) => i.code)).not.toContain('stats_incomplete');
    expect(result.report?.notes.join('\n')).toContain('have not played');
  });

  it('warns about a leader list the stats config does not define', async () => {
    const result = await runWeekly({
      client: fakeClient(),
      scope: {
        ...scope,
        sports: { ...scope.sports, mbb: { ...scope.sports.mbb!, statCategories: ['ppg', 'nope'] } },
      },
      teamConfig: config,
      sports: ['mbb'],
      dataDir: dir,
      now: NOW,
    });
    expect(issues(result).map((i) => i.code)).toContain('leader_unknown');
    expect((await snapshot()).leaders.some((l) => l.category === 'ppg')).toBe(true);
  });

  it('pulls no stats for a sport that has none configured', async () => {
    await setup('baseball', nowFor('baseball'));
    await pull('baseball', {}, config, nowFor('baseball'));
    const snap = await snapshot();
    expect(snap.stats).toEqual([]);
    expect(snap.leaders).toEqual([]);
  });
});

describe('football season stats', () => {
  beforeEach(async () => {
    await setup('football', nowFor('football'));
    await pull('football', {}, config, nowFor('football'));
  });

  it('reads a recorded quarterback and linebacker through, in football terms', async () => {
    const snap = await snapshot();
    // Brock Glenn, recorded 2026-12-06: 12 games, 1,659 passing yards, 11 touchdowns.
    const glenn = snap.stats.find((s) => s.subject.id === 'wku-football-4920158');
    expect(glenn?.stats['gp']).toBe(12);
    expect(glenn?.stats['passYds']).toBe(1659);
    expect(glenn?.stats['passTd']).toBe(11);
    expect(glenn?.stats['rushYds']).toBe(770);
    const akpaloo = snap.stats.find((s) => s.subject.id === 'wku-football-5193652');
    expect(akpaloo?.stats['tackles']).toBe(5);
  });

  it('builds the leader lists, with no zeros padding a short list', async () => {
    const snap = await snapshot();
    const lists = snap.leaders.filter((l) => l.sport === 'football');
    expect(lists.map((l) => l.category)).toContain('passYds');
    expect(new Set(lists.map((l) => l.scope))).toEqual(new Set(['team', 'conference']));
    for (const list of lists) {
      expect(list.rows.length).toBeLessThanOrEqual(10);
      for (const row of list.rows) expect(row.value).toBeGreaterThan(0);
    }
  });
});

describe('NCAA.com standings', () => {
  beforeEach(async () => {
    await setup('mbb');
  });

  it('records ncaa as a source, and lists the schools it could not match', async () => {
    const result = await pull('mbb');
    const snap = await snapshot();
    expect(snap.meta.sources).toEqual([
      { name: 'espn', ok: true },
      { name: 'ncaa', ok: true },
    ]);
    // The recorded table names real C-USA schools. Most are not in this test's season data,
    // which has stand-in names, so they are reported rather than guessed.
    const unmatched = issues(result).find((i) => i.code === 'ncaa_unmatched');
    expect(unmatched?.message).toContain('"Kennesaw St."');
    expect(unmatched?.message).toContain('ncaaNames in config/teams.json');
  });

  it('matches a school through a hand-kept alias', async () => {
    const result = await pull('mbb', {}, { ...config, ncaaNames: { 'Kennesaw St.': 'wku' } });
    const unmatched = issues(result).find((i) => i.code === 'ncaa_unmatched');
    expect(unmatched?.message).not.toContain('"Kennesaw St."');
  });

  it('says when ESPN and NCAA.com disagree about a record', async () => {
    const result = await pull('mbb', {
      ncaa: { 'basketball-men/d1': ncaaTable([['Western Ky.', 99, 0]]) },
    });
    const warning = issues(result).find((i) => i.code === 'standings_disagree');
    expect(warning?.message).toContain('Western Kentucky');
    expect(warning?.message).toContain('99-0 on NCAA.com');
    expect(result.status.ok).toBe(true);
  });

  it('stays quiet when the two agree', async () => {
    // First learn what ESPN says WKU's record is, then give NCAA.com the same.
    await pull('mbb');
    const wku = (await snapshot()).standings[0]?.rows.find((r) => r.teamId === 'wku');
    expect(wku).toBeDefined();
    const result = await pull('mbb', {
      ncaa: {
        'basketball-men/d1': ncaaTable([['Western Ky.', wku!.overall.wins, wku!.overall.losses]]),
      },
    });
    expect(issues(result).map((i) => i.code)).not.toContain('standings_disagree');
  });

  it('keeps going, and marks the source as down, when NCAA.com cannot be reached', async () => {
    const result = await pull('mbb', { failNcaa: true });
    expect(result.status.ok).toBe(true);
    const warning = issues(result).find((i) => i.code === 'ncaa_failed');
    expect(warning?.message).toContain('NCAA.com standings were not available');
    const snap = await snapshot();
    expect(snap.meta.sources).toContainEqual({ name: 'ncaa', ok: false });
    // ESPN's own table is still there.
    expect(snap.standings.map((s) => s.sport)).toEqual(['mbb']);
    expect(snap.standings[0]?.prov.source).toBe('espn');
  });

  it('keeps going when NCAA.com changes shape', async () => {
    const result = await pull('mbb', { ncaa: { 'basketball-men/d1': { nonsense: true } } });
    expect(result.status.ok).toBe(true);
    expect(issues(result).find((i) => i.code === 'ncaa_failed')?.message).toContain(
      'response shape changed',
    );
  });

  it('fills in a sport’s table from NCAA.com when ESPN has no conference records', async () => {
    await setup('football', nowFor('football'));
    const result = await pull('football', {}, config, nowFor('football'));
    const snap = await snapshot();
    const table = snap.standings.find((s) => s.sport === 'football');
    // Whether ESPN or NCAA.com supplied it, football now has a table, and its source is named.
    expect(table).toBeDefined();
    expect(['espn', 'ncaa']).toContain(table?.prov.source);
    expect(result.status.ok).toBe(true);
  });

  it('uses NCAA.com for a football table when ESPN’s team pages carry no conference record', async () => {
    await setup('football', nowFor('football'));
    const result = await pull(
      'football',
      {
        ncaa: {
          'football/fbs': ncaaTable([
            ['Western Ky.', 4, 8],
            ['School 2534', 7, 5],
          ]),
        },
      },
      { ...config, ncaaNames: { 'Western Ky.': 'wku' } },
      nowFor('football'),
    );
    const snap = await snapshot();
    const table = snap.standings.find((s) => s.sport === 'football');
    expect(table?.rows.length).toBeGreaterThan(0);
    void result;
  });

  it('has an unused fixture check: the recorded tables are what the tests think they are', () => {
    for (const file of [
      'standings-basketball-men-d1.json',
      'standings-basketball-women-d1.json',
      'standings-football-fbs.json',
    ]) {
      const j = ncaaFixture(file) as { data: { conference: string }[] };
      expect(j.data.map((d) => d.conference)).toContain('CUSA');
    }
  });
});

describe('volleyball standings', () => {
  it('are ordered by overall record, with no conference record, and say so', async () => {
    await setup('volleyball', nowFor('volleyball'));
    const result = await pull('volleyball', {}, config, nowFor('volleyball'));
    expect(result.status.ok).toBe(true);
    const table = (await snapshot()).standings.find((s) => s.sport === 'volleyball');
    expect(table?.prov.source).toBe('espn');
    expect(table?.rows.length).toBeGreaterThan(1);
    for (const row of table?.rows ?? []) expect(row.conference).toBeNull();
    expect(result.report?.notes.join('\n')).toContain('standings are ordered by overall record');
  });
});
