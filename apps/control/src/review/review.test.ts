import { describe, expect, it } from 'vitest';
import { Report, SeasonData, Snapshot, type OverrideEntry } from '@extra-point/schema';
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { applyAll } from '../overrides/index.ts';
import { parseCsv } from './csv.ts';
import { entityFields, hitForEntity, searchEntities, standingsRows } from './entities.ts';
import {
  confirmedKeysText,
  groupIssues,
  loadReports,
  parseCrosswalk,
  unconfirmed,
} from './reports.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const data = { season, snapshot, timezone: 'America/Chicago' };
const WEEK = '2027-W06';

describe('csv', () => {
  it('reads quotes, doubled quotes, line breaks in cells and Windows line ends', () => {
    expect(parseCsv('a,b\r\n"x, y","say ""hi"""\n"two\nlines",z\n\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', 'z'],
    ]);
    expect(parseCsv('﻿a\n1')).toEqual([['a'], ['1']]);
    expect(parseCsv('')).toEqual([]);
  });
});

describe('the crosswalk', () => {
  const text =
    'sport,our id,school,conference,ESPN id,confirm as,confirmed\n' +
    'mbb,wku,Western Kentucky,Conference USA,98,mbb:98,true\n' +
    'mbb,liberty,Liberty,Conference USA,2335,mbb:2335,false\n' +
    'football,liberty,Liberty,Conference USA,2335,football:2335,false\n';

  it('reads the table season setup writes', () => {
    const rows = parseCrosswalk(text);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ ourId: 'wku', confirmAs: 'mbb:98', confirmed: true });
    expect(unconfirmed(rows).map((r) => r.confirmAs)).toEqual(['mbb:2335', 'football:2335']);
    expect(confirmedKeysText(unconfirmed(rows))).toBe('"mbb:2335",\n"football:2335"');
  });

  it('a file with other columns reads as nothing rather than as nonsense', () => {
    expect(parseCrosswalk('a,b\n1,2')).toEqual([]);
    expect(parseCrosswalk('')).toEqual([]);
  });
});

describe('the issue list', () => {
  const report = (kind: 'weekly' | 'season', issues: Report['issues']): Report => ({
    kind,
    generatedAt: '2027-02-12T10:00:00.000Z',
    week: kind === 'weekly' ? WEEK : null,
    season: '2026-27',
    issues,
    notes: [],
  });
  const warn = (
    message: string,
    sport: 'mbb' | 'football' | null,
    entity: string | null = null,
  ) => ({
    severity: 'warning' as const,
    code: 'x',
    message,
    sport,
    entity,
  });
  const error = (message: string, sport: 'mbb' | 'football' | null) => ({
    severity: 'error' as const,
    code: 'y',
    message,
    sport,
    entity: null,
  });

  it('groups by sport with the worst first, errors before warnings, no sport last', () => {
    const groups = groupIssues({
      weekly: report('weekly', [warn('w1', 'mbb'), error('e1', 'football'), warn('w0', null)]),
      seasonReports: [report('season', [error('e2', 'mbb'), warn('w2', 'mbb')])],
    });
    expect(groups.map((g) => [g.sport, g.errors, g.warnings])).toEqual([
      ['football', 1, 0],
      ['mbb', 1, 2],
      [null, 0, 1],
    ]);
    expect(groups[1]!.issues.map((i) => i.message)).toEqual(['e2', 'w1', 'w2']);
  });

  it('shows the same problem once even when both reports have it', () => {
    const same = warn('Campbellsville has no logo', 'mbb', 'teams.campbellsville');
    const groups = groupIssues({
      weekly: report('weekly', [same]),
      seasonReports: [report('season', [same])],
    });
    expect(groups[0]!.issues).toHaveLength(1);
    expect(groups[0]!.issues[0]!.from).toBe('weekly');
  });

  it('with no reports there is nothing to list', () => {
    expect(groupIssues({ weekly: null, seasonReports: [] })).toEqual([]);
  });
});

describe('loading the reports', () => {
  const manifest = {
    schemaVersion: 1 as const,
    generatedAt: '2027-02-12T10:00:00.000Z',
    week: WEEK,
    snapshot: 'snapshots/a.json',
    report: 'snapshots/a.report.json',
    seasonData: 'season/2026-27.json',
    errors: 0,
    warnings: 0,
  };
  const goodReport = {
    kind: 'weekly',
    generatedAt: '2027-02-12T10:00:00.000Z',
    week: WEEK,
    season: '2026-27',
    issues: [],
    notes: [],
  };
  const fakeFetch = (files: Record<string, string>) => async (url: RequestInfo | URL) => {
    const path = new URL(String(url)).pathname.replace('/data/', '');
    const body = files[path];
    return body === undefined
      ? new Response('', { status: 404 })
      : new Response(body, { status: 200 });
  };
  const options = (files: Record<string, string>) => ({
    base: 'http://x/data/',
    manifest,
    season: { ...season, meta: { ...season.meta, season: '2026-27' } },
    sports: ['mbb', 'football'] as const,
    fetchImpl: fakeFetch(files) as typeof fetch,
  });

  it('reads the weekly report, the season reports that exist and the crosswalk', async () => {
    const result = await loadReports(
      options({
        'snapshots/a.report.json': JSON.stringify(goodReport),
        'season/2026-27-mbb.report.json': JSON.stringify({ ...goodReport, kind: 'season' }),
        'season/2026-27-crosswalk.csv':
          'sport,our id,school,conference,ESPN id,confirm as,confirmed\nmbb,wku,WKU,CUSA,98,mbb:98,true\n',
      }),
    );
    expect(result.weekly?.kind).toBe('weekly');
    expect(result.seasonReports).toHaveLength(1);
    expect(result.crosswalk).toHaveLength(1);
    expect(result.problems).toEqual([]);
  });

  it('a missing weekly report is a problem to show; missing season reports and crosswalk are not', async () => {
    const result = await loadReports(options({}));
    expect(result.weekly).toBeNull();
    expect(result.problems).toEqual(['The weekly report is missing (HTTP 404).']);
    expect(result.seasonReports).toEqual([]);
    expect(result.crosswalk).toEqual([]);
  });

  it('a report in the wrong format is named, not parsed into nonsense', async () => {
    const result = await loadReports(options({ 'snapshots/a.report.json': '{"kind":"weekly"}' }));
    expect(result.problems).toEqual(['The weekly report is not in the expected format.']);
  });
});

describe('searching the data', () => {
  it('finds a player by name and says which team and sport', () => {
    const hits = searchEntities(data, 'hale');
    expect(hits[0]).toMatchObject({
      key: 'players.wku-mbb-0012',
      kind: 'player',
      label: 'Marcus Hale',
    });
    expect(hits[0]!.detail).toContain('Western Kentucky');
  });

  it('needs every word, in the name or the detail', () => {
    expect(searchEntities(data, 'marcus liberty')).toEqual([]);
    expect(searchEntities(data, 'marcus western').map((h) => h.key)).toContain(
      'players.wku-mbb-0012',
    );
  });

  it('finds teams, games and standings tables too', () => {
    expect(
      searchEntities(data, 'liberty')
        .map((h) => h.kind)
        .sort(),
    ).toEqual(expect.arrayContaining(['team', 'game', 'player']));
    expect(searchEntities(data, 'standings')[0]).toMatchObject({ kind: 'standings' });
  });

  it('dates a night game by the show’s time zone, not by UTC', () => {
    // Stored as 2027-02-07T00:00:00Z, which is 6 PM on February 6 in Bowling Green.
    const game = searchEntities(data, 'western liberty').find((h) => h.kind === 'game');
    expect(game!.detail).toContain('Sat, Feb 6');
  });

  it('names that start with the query come before names that only contain it', () => {
    const hits = searchEntities(data, 'ken');
    expect(hits.length).toBeGreaterThan(0);
    expect(
      hits[0]!.label
        .toLowerCase()
        .split(/\s+/)
        .some((w) => w.startsWith('ken')),
    ).toBe(true);
  });

  it('an empty query finds nothing', () => {
    expect(searchEntities(data, '   ')).toEqual([]);
  });

  it('a report entity opens the right thing, and an unknown one opens nothing', () => {
    expect(hitForEntity(data, 'players.wku-mbb-0012')?.label).toBe('Marcus Hale');
    expect(hitForEntity(data, 'teams.liberty')?.label).toBe('Liberty');
    expect(hitForEntity(data, 'players.nobody')).toBeNull();
  });
});

describe('the fields of one entity', () => {
  const hit = { key: 'players.wku-mbb-0012', kind: 'player' as const };
  const edit = (path: string, value: unknown, scope: OverrideEntry['scope']): OverrideEntry => ({
    path,
    value,
    scope,
    week: scope === 'week' ? WEEK : null,
  });

  it('lists values and where they came from, with nothing marked as overridden', () => {
    const rows = entityFields(data, data, [], WEEK, hit);
    const name = rows.find((r) => r.label === 'Name on graphics')!;
    expect(name).toMatchObject({
      path: 'players.wku-mbb-0012.displayName',
      value: 'Marcus Hale',
      original: 'Marcus Hale',
      override: null,
      type: 'text',
    });
    expect(name.source).toBe('fixture');
    expect(rows.find((r) => r.label === 'Photo')!.type).toBe('photo');
  });

  it('shows the edited value, the original and which kind of override it is', () => {
    const overrides = [
      edit('players.wku-mbb-0012.displayName', 'Marc Hale', 'permanent'),
      edit('players.wku-mbb-0012.hometown', null, 'week'),
    ];
    const applied = applyAll(season, snapshot, overrides, WEEK);
    const rows = entityFields(data, { ...applied, timezone: data.timezone }, overrides, WEEK, hit);
    expect(rows.find((r) => r.label === 'Name on graphics')).toMatchObject({
      value: 'Marc Hale',
      original: 'Marcus Hale',
      override: 'permanent',
    });
    expect(rows.find((r) => r.label === 'Hometown')).toMatchObject({
      value: null,
      override: 'week',
    });
  });

  it('this week’s edit is the one shown when both scopes have one', () => {
    const overrides = [
      edit('players.wku-mbb-0012.displayName', 'Perm', 'permanent'),
      edit('players.wku-mbb-0012.displayName', 'Week', 'week'),
    ];
    const applied = applyAll(season, snapshot, overrides, WEEK);
    const row = entityFields(
      data,
      { ...applied, timezone: data.timezone },
      overrides,
      WEEK,
      hit,
    ).find((r) => r.label === 'Name on graphics')!;
    expect(row.override).toBe('week');
  });

  it('teams and games have their own fields, and the read-only ones cannot be edited', () => {
    const team = entityFields(data, data, [], WEEK, { key: 'teams.liberty', kind: 'team' });
    expect(team.map((r) => r.label)).toContain('Primary color');
    const game = entityFields(data, data, [], WEEK, {
      key: 'games.mbb-2027-02-07-wku-lib',
      kind: 'game',
    });
    expect(game.find((r) => r.label === 'Status')!.type).toBe('readonly');
    expect(game.find((r) => r.label === 'Venue')!.type).toBe('text');
  });

  it('an entity that is not there has no fields', () => {
    expect(entityFields(data, data, [], WEEK, { key: 'players.zz', kind: 'player' })).toEqual([]);
  });

  it('a standings table lists rows in rank order', () => {
    const rows = standingsRows(data, { key: 'standings.0' });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.map((r) => Number(r[0]))).toEqual(
      [...rows.map((r) => Number(r[0]))].sort((a, b) => a - b),
    );
    expect(standingsRows(data, { key: 'standings.9' })).toEqual([]);
  });
});
