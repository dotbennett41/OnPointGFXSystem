import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  Manifest,
  RunStatus,
  SeasonData,
  Snapshot,
  type Game,
  type Report,
  type TeamRecord,
} from '@extra-point/schema';
import { NOW, config, fakeClient, scope } from '../shared/fake-espn.ts';
import { readJsonFile } from '../shared/files.ts';
import { runSeason } from '../season/run.ts';
import { buildStandings, trimGames } from './build.ts';
import { runWeekly, sportsInSeason } from './run.ts';
import { needsAttention, summarize } from './summary.ts';
import { validateWeekly } from './validate.ts';
import { fileStamp, localDate, scoreboardDates, weekId } from './week.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'weekly-'));
  // The weekly job reads season data, so set one up first, from the same recordings.
  await runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    now: NOW,
  });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const weekly = (options: Parameters<typeof fakeClient>[0] = {}) =>
  runWeekly({ client: fakeClient(options), scope, sports: ['mbb'], dataDir: dir, now: NOW });
const read = async (file: string) =>
  JSON.parse(await readFile(path.join(dir, file), 'utf8')) as unknown;

describe('runWeekly with rosterTeams "schedule"', () => {
  it('collects stats for non-conference opponents, and keeps them out of the conference leaders', async () => {
    const outsideConference = ['2534', '45', '48'];
    const wide = {
      ...scope,
      sports: {
        ...scope.sports,
        mbb: { ...scope.sports['mbb']!, rosterTeams: 'schedule' as const },
      },
    };
    // Start the season file again, so the teams the setup in beforeEach made members are not kept.
    await rm(path.join(dir, 'season'), { recursive: true, force: true });
    // Season setup first, with rosters for the whole schedule; then the weekly pull.
    await runSeason({
      client: fakeClient({ outsideConference }),
      scope: wide,
      teamConfig: config,
      sport: 'mbb',
      season: '2026-27',
      dataDir: dir,
      now: NOW,
    });
    await runWeekly({
      client: fakeClient({ outsideConference }),
      scope: wide,
      sports: ['mbb'],
      dataDir: dir,
      now: NOW,
    });
    const latest = Manifest.parse(await read('latest.json'));
    const snapshot = Snapshot.parse(await read(latest.snapshot));
    const season = SeasonData.parse(await read('season/2026-27.json'));
    const outside = new Set(
      Object.values(season.teams)
        .filter((t) => t.conference === null)
        .map((t) => t.id),
    );
    expect(outside.size).toBeGreaterThan(0);
    const owner = (id: string) => season.players[id]?.teamId ?? '';
    const lineTeams = new Set(
      snapshot.stats
        .filter((l) => l.scope === 'season' && l.subject.kind === 'player')
        .map((l) => owner(l.subject.id)),
    );
    expect([...outside].some((t) => lineTeams.has(t))).toBe(true);
    for (const leader of snapshot.leaders.filter((l) => l.scope === 'conference'))
      for (const row of leader.rows) expect(outside.has(owner(row.subjectId))).toBe(false);
  });
});

describe('runWeekly', () => {
  it('writes a snapshot, a report, the latest pointer and the run status', async () => {
    const { status, report } = await weekly();
    expect(status.ok).toBe(true);
    expect(status.week).toBe('2026-W49');
    expect(report?.kind).toBe('weekly');

    const latest = Manifest.parse(await read('latest.json'));
    expect(latest.snapshot).toMatch(/^snapshots\/2026-W49-20261205T150000Z\.json$/);
    await stat(path.join(dir, latest.report));
    const snapshot = Snapshot.parse(await read(latest.snapshot));
    expect(snapshot.meta.homeTeamId).toBe('wku');
    expect(snapshot.meta.errors).toBe(latest.errors);
    expect(Object.keys(snapshot.games).length).toBeGreaterThan(5);
    expect(snapshot.records.some((r) => r.teamId === 'wku')).toBe(true);
    expect(snapshot.standings[0]?.conference).toBe('Conference USA');

    const season = SeasonData.parse(await read('season/2026-27.json'));
    expect(snapshot.meta.seasonDataVersion).toBe(season.meta.version);
    expect(RunStatus.parse(await read('last-run.json')).ok).toBe(true);
  });

  it('keeps only the recent finals and next games for the home team', async () => {
    await weekly();
    const latest = Manifest.parse(await read('latest.json'));
    const snapshot = Snapshot.parse(await read(latest.snapshot));
    const home = Object.values(snapshot.games).filter(
      (g) => g.homeTeamId === 'wku' || g.awayTeamId === 'wku',
    );
    expect(home.filter((g) => g.status === 'final').length).toBeLessThanOrEqual(8);
    expect(home.filter((g) => g.status !== 'final').length).toBeLessThanOrEqual(8);
  });

  it('keeps the previous snapshot as latest when ESPN fails', async () => {
    await weekly();
    const before = await readFile(path.join(dir, 'latest.json'), 'utf8');
    const later = () => new Date('2026-12-12T15:00:00.000Z');
    const { status, report } = await runWeekly({
      client: fakeClient({ failScheduleFor: '98' }),
      scope,
      sports: ['mbb'],
      dataDir: dir,
      now: later,
    });
    expect(status.ok).toBe(false);
    expect(status.message).toContain("Men's basketball failed: 503 for schedule");
    expect(report).toBeNull();
    expect(await readFile(path.join(dir, 'latest.json'), 'utf8')).toBe(before);
    const saved = RunStatus.parse(await read('last-run.json'));
    expect(saved.ok).toBe(false);
    expect(saved.week).toBe('2026-W50');
  });

  it('fails clearly when season setup has not been run', async () => {
    await rm(path.join(dir, 'season'), { recursive: true });
    const { status } = await weekly();
    expect(status.ok).toBe(false);
    expect(status.message).toContain('Run season setup first');
    expect(await readJsonFile(path.join(dir, 'latest.json'))).toBeUndefined();
  });

  it('never throws, even on a broken season file', async () => {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(path.join(dir, 'season/2026-27.json'), '{"nonsense": true}');
    const { status } = await weekly();
    expect(status.ok).toBe(false);
  });

  it('does not write two snapshots for one run time, and a later run adds another', async () => {
    await weekly();
    const later = () => new Date('2026-12-12T15:00:00.000Z');
    await runWeekly({ client: fakeClient(), scope, sports: ['mbb'], dataDir: dir, now: later });
    const latest = Manifest.parse(await read('latest.json'));
    expect(latest.week).toBe('2026-W50');
    await stat(path.join(dir, 'snapshots/2026-W49-20261205T150000Z.json'));
  });
});

describe('runWeekly with more than one sport', () => {
  const setup = (sport: 'mbb' | 'wbb') =>
    runSeason({
      client: fakeClient(),
      scope,
      teamConfig: config,
      sport,
      season: '2026-27',
      dataDir: dir,
      now: NOW,
    });
  const both = (options: Parameters<typeof fakeClient>[0] = {}) =>
    runWeekly({
      client: fakeClient(options),
      scope,
      sports: ['mbb', 'wbb'],
      dataDir: dir,
      now: NOW,
    });

  it('puts every sport in season in the one snapshot', async () => {
    await setup('wbb');
    const { status } = await both();
    expect(status.ok).toBe(true);
    const latest = Manifest.parse(await read('latest.json'));
    const snapshot = Snapshot.parse(await read(latest.snapshot));

    const games = Object.values(snapshot.games);
    const count = (sport: string) => games.filter((g) => g.sport === sport).length;
    expect(count('mbb')).toBeGreaterThan(5);
    expect(count('wbb')).toBeGreaterThan(5);
    // WKU is one team across sports, with a record for each.
    const wkuRecords = snapshot.records.filter((r) => r.teamId === 'wku').map((r) => r.sport);
    expect(wkuRecords.sort()).toEqual(['mbb', 'wbb']);
    expect(snapshot.standings.map((s) => s.sport).sort()).toEqual(['mbb', 'wbb']);
    // Game ids carry the sport, so the two schedules never collide.
    expect(new Set(games.map((g) => g.id)).size).toBe(games.length);
  });

  it('carries the recorded women’s overtime game with its five-period line score', async () => {
    await setup('wbb');
    await both();
    const latest = Manifest.parse(await read('latest.json'));
    const snapshot = Snapshot.parse(await read(latest.snapshot));
    // WKU lost 82-79 at Campbell in overtime on 2026-12-02. Basketball has four periods in
    // women's play, so the fifth is the overtime.
    const game = Object.values(snapshot.games).find(
      (g) =>
        g.sport === 'wbb' &&
        g.status === 'final' &&
        g.date.startsWith('2026-12-02') &&
        (g.homeTeamId === 'wku' || g.awayTeamId === 'wku'),
    );
    expect(game?.periods?.length).toBe(5);
    expect(Object.values(game?.score ?? {}).sort()).toEqual([79, 82]);
  });

  it('publishes nothing when one sport fails, and names the sport', async () => {
    await setup('wbb');
    await both();
    const before = await readFile(path.join(dir, 'latest.json'), 'utf8');
    const later = () => new Date('2026-12-12T15:00:00.000Z');
    const { status } = await runWeekly({
      client: fakeClient({ failSport: 'wbb' }),
      scope,
      sports: ['mbb', 'wbb'],
      dataDir: dir,
      now: later,
    });
    expect(status.ok).toBe(false);
    expect(status.message).toContain("Women's basketball failed");
    expect(await readFile(path.join(dir, 'latest.json'), 'utf8')).toBe(before);
  });

  it('says to run season setup when a sport has none', async () => {
    // Only men's basketball was set up.
    const { status } = await both();
    expect(status.ok).toBe(false);
    expect(status.message).toContain("Women's basketball failed");
    expect(status.message).toContain('Run season setup');
  });

  it('pulls only the sports marked in season', () => {
    expect(sportsInSeason(scope)).toEqual(['mbb', 'wbb']);
    const off = {
      ...scope,
      sports: { ...scope.sports, wbb: { ...scope.sports.wbb!, inSeason: false } },
    };
    expect(sportsInSeason(off)).toEqual(['mbb']);
  });
});

describe('week helpers', () => {
  it('numbers ISO weeks, including the year boundary', () => {
    const at = (iso: string) => weekId(new Date(iso), 'America/New_York');
    expect(at('2026-12-05T15:00:00Z')).toBe('2026-W49');
    expect(at('2026-12-31T12:00:00Z')).toBe('2026-W53');
    expect(at('2027-01-01T12:00:00Z')).toBe('2026-W53');
    expect(at('2027-01-04T12:00:00Z')).toBe('2027-W01');
  });

  it('uses the Eastern date, not the UTC date, for the week and the day', () => {
    // Sunday night in Eastern is already Monday in UTC.
    const sundayNight = new Date('2026-12-07T04:00:00Z');
    expect(localDate(sundayNight, 'America/New_York')).toBe('2026-12-06');
    expect(weekId(sundayNight, 'America/New_York')).toBe('2026-W49');
    expect(weekId(new Date('2026-12-07T06:00:00Z'), 'America/New_York')).toBe('2026-W50');
  });

  it('lists scoreboard days oldest first, across a month end', () => {
    expect(scoreboardDates(new Date('2026-12-02T15:00:00Z'), 3, 'America/New_York')).toEqual([
      '20261129',
      '20261130',
      '20261201',
      '20261202',
    ]);
  });

  it('lists the right days across a daylight-saving change', () => {
    const dates = scoreboardDates(new Date('2027-03-15T15:00:00Z'), 3, 'America/New_York');
    expect(dates).toEqual(['20270312', '20270313', '20270314', '20270315']);
  });

  it('makes file-name-safe stamps', () => {
    expect(fileStamp(new Date('2026-12-05T15:00:00.123Z'))).toBe('20261205T150000Z');
  });
});

const game = (over: Partial<Game> & { id: string }): Game => ({
  sport: 'mbb',
  date: '2026-12-01T00:00:00.000Z',
  homeTeamId: 'wku',
  awayTeamId: 'liberty',
  status: 'final',
  score: { home: 70, away: 60 },
  periods: null,
  venue: null,
  broadcast: null,
  conferenceGame: null,
  prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
  ...over,
});

describe('trimGames', () => {
  it('keeps the latest finals and the earliest upcoming games, and every other team’s game', () => {
    const games = Object.fromEntries(
      [
        game({ id: 'a', date: '2026-11-01T00:00:00.000Z' }),
        game({ id: 'b', date: '2026-11-08T00:00:00.000Z' }),
        game({ id: 'c', date: '2026-11-15T00:00:00.000Z' }),
        game({ id: 'd', date: '2026-12-10T00:00:00.000Z', status: 'scheduled', score: null }),
        game({ id: 'e', date: '2026-12-17T00:00:00.000Z', status: 'scheduled', score: null }),
        game({ id: 'x', homeTeamId: 'tulane', awayTeamId: 'uab' }),
      ].map((g) => [g.id, g]),
    );
    const kept = Object.keys(trimGames(games, 'wku', 2, 1)).sort();
    expect(kept).toEqual(['b', 'c', 'd', 'x']);
  });
});

describe('buildStandings', () => {
  const season = SeasonData.parse({
    meta: {
      schemaVersion: 1,
      season: '2026-27',
      version: 'v',
      generatedAt: '2026-12-05T15:00:00.000Z',
      homeTeamId: 'wku',
    },
    teams: Object.fromEntries(
      ['wku', 'liberty', 'rice'].map((id) => [
        id,
        {
          id,
          school: id,
          shortName: id,
          abbrev: id,
          mascot: null,
          conference: id === 'rice' ? 'American' : 'Conference USA',
          colors: { primary: null, secondary: null },
          logos: { primary: null, onDark: null, onLight: null },
          sourceIds: {},
          prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
        },
      ]),
    ),
    players: {},
  });
  const record = (
    teamId: string,
    conf: [number, number],
    overall: [number, number],
  ): TeamRecord => ({
    teamId,
    sport: 'mbb',
    overall: { wins: overall[0], losses: overall[1], ties: null },
    conference: { wins: conf[0], losses: conf[1], ties: null },
    home: null,
    away: null,
    streak: null,
    prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
  });

  it('ranks by conference record, then overall, shares a rank on a tie, and skips other conferences', () => {
    const standings = buildStandings({
      sport: 'mbb',
      conference: 'Conference USA',
      season,
      records: [
        record('wku', [2, 1], [8, 3]),
        record('liberty', [2, 1], [8, 3]),
        record('rice', [3, 0], [9, 2]),
      ],
      asOf: '2026-12-05T15:00:00.000Z',
    });
    expect(standings?.rows.map((r) => [r.teamId, r.rank])).toEqual([
      ['liberty', 1],
      ['wku', 1],
    ]);
  });

  it('returns null when no member has a conference record', () => {
    expect(
      buildStandings({
        sport: 'mbb',
        conference: 'Conference USA',
        season,
        records: [],
        asOf: '2026-12-05T15:00:00.000Z',
      }),
    ).toBeNull();
  });
});

describe('validateWeekly', () => {
  const season = SeasonData.parse(
    JSON.parse(readFileSync(new URL('../../fixtures/season-basic.json', import.meta.url), 'utf8')),
  );
  const base = {
    sport: 'mbb' as const,
    homeTeamId: 'wku',
    season,
    crosswalk: {},
    games: {},
    records: [],
    unmapped: [],
    collectWarnings: [],
    now: NOW(),
  };

  it('is an error when the home team has no games', () => {
    const { issues } = validateWeekly(base);
    expect(issues.find((i) => i.code === 'no_home_games')?.severity).toBe('error');
  });

  it('is an error when a final game has no score, and points at the game', () => {
    const bad = game({ id: 'g1', score: null });
    const { issues } = validateWeekly({ ...base, games: { g1: bad } });
    const issue = issues.find((i) => i.code === 'final_no_score');
    expect(issue?.severity).toBe('error');
    expect(issue?.entity).toBe('games.g1');
  });

  it('warns about a game still scheduled a day after it started', () => {
    const stale = game({
      id: 'g2',
      status: 'scheduled',
      score: null,
      date: '2026-12-03T00:00:00.000Z',
    });
    expect(validateWeekly({ ...base, games: { g2: stale } }).issues.map((i) => i.code)).toContain(
      'stale_scheduled',
    );
  });

  it('turns unmapped teams and source problems into warnings', () => {
    const { issues } = validateWeekly({
      ...base,
      games: { g: game({ id: 'g' }) },
      unmapped: [{ espnId: '9', name: 'Mystery U' }],
      collectWarnings: ['Scoreboard 20261204 failed'],
    });
    expect(issues.filter((i) => i.severity === 'warning').map((i) => i.code)).toEqual(
      expect.arrayContaining(['unmapped_team', 'source_warning']),
    );
  });

  it('says so when WKU has not played yet, without calling it a problem', () => {
    const future = game({
      id: 'f',
      status: 'scheduled',
      score: null,
      date: '2026-12-20T00:00:00.000Z',
    });
    const { issues, notes } = validateWeekly({ ...base, games: { f: future } });
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(notes.some((n) => n.includes('has not played yet'))).toBe(true);
  });
});

describe('summarize', () => {
  const failed = RunStatus.parse({
    ranAt: '2026-12-05T15:00:00.000Z',
    ok: false,
    week: '2026-W49',
    errors: 1,
    warnings: 0,
    message: 'Weekly pull failed: ESPN down',
  });
  const report: Report = {
    kind: 'weekly',
    generatedAt: failed.ranAt,
    week: '2026-W49',
    season: '2026-27',
    issues: [
      {
        severity: 'error',
        code: 'x',
        message: 'Rice is final with no score',
        sport: 'mbb',
        entity: null,
      },
      {
        severity: 'warning',
        code: 'y',
        message: 'Campbellsville has no logo',
        sport: 'mbb',
        entity: null,
      },
    ],
    notes: ['No conference games played yet'],
  };

  it('says a failure keeps the previous week and lists errors, warnings and notes', () => {
    const text = summarize(failed, report);
    expect(text).toContain('FAILED');
    expect(text).toContain('previous week');
    expect(text).toContain('- Rice is final with no score');
    expect(text).toContain('- Campbellsville has no logo');
    expect(text).toContain('- No conference games played yet');
  });

  it('asks for attention on a failure or an error, not on warnings alone', () => {
    expect(needsAttention(failed)).toBe(true);
    const ok = { ...failed, ok: true };
    expect(needsAttention({ ...ok, errors: 1 })).toBe(true);
    expect(needsAttention({ ...ok, errors: 0, warnings: 5 })).toBe(false);
  });
});
