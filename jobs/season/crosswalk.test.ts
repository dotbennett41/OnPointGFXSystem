import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseCsv } from '../adapters/manualcsv/csv.ts';
import type { Scope, TeamConfig } from '../shared/config.ts';
import { NOW, config, fakeClient, scope } from '../shared/fake-espn.ts';
import { crosswalkReport, crosswalkRows, type CrosswalkRow } from './crosswalk.ts';
import type { CutoutFn } from './cutout.ts';
import { runSeason } from './run.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'crosswalk-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const withHeadshots: Scope = {
  ...scope,
  sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, headshots: 'home' } },
};
const okCutout: CutoutFn = async (input, output) => {
  await writeFile(output, await readFile(input));
  return { removedBackground: false };
};

const setup = (teamConfig: TeamConfig = config, cutout: CutoutFn = okCutout) =>
  runSeason({
    client: fakeClient(),
    scope: withHeadshots,
    teamConfig,
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    manualDir: path.join(dir, 'none'),
    cutout,
    now: NOW,
  });

describe('the headshot gap list', () => {
  it('names the WKU players with no headshot, in one warning', async () => {
    const failing: CutoutFn = async (input, output) => {
      if (input.includes('5313164')) throw new Error('cannot read the photo');
      return okCutout(input, output);
    };
    const { report } = await setup(config, failing);
    const gap = report.issues.find((i) => i.code === 'headshots_missing');
    expect(gap?.severity).toBe('warning');
    expect(gap?.message).toBe(
      '1 of 14 Western Kentucky players have no headshot: Armelo Boone (#12)',
    );
    expect(gap?.entity).toBe('teams.wku');
    expect(report.notes).toContain('Headshots: 13 of 14 players have one');
  });

  it('says nothing when every WKU player has one', async () => {
    const { report } = await setup();
    expect(report.issues.map((i) => i.code)).not.toContain('headshots_missing');
    expect(report.notes).toContain('Headshots: 14 of 14 players have one');
  });

  it('does not list a sport that has no roster yet as a gap', async () => {
    const { report } = await runSeason({
      client: fakeClient(),
      scope: {
        ...scope,
        sports: {
          ...scope.sports,
          volleyball: { ...scope.sports['volleyball']!, headshots: 'home' },
        },
      },
      teamConfig: config,
      sport: 'volleyball',
      season: '2026-27',
      dataDir: dir,
      manualDir: path.join(dir, 'none'),
      cutout: okCutout,
      now: NOW,
    });
    expect(report.issues.map((i) => i.code)).not.toContain('headshots_missing');
    expect(report.issues.map((i) => i.code)).toContain('roster_manual');
  });
});

describe('the crosswalk table', () => {
  it('writes every team for a person to check, with the pinned one already confirmed', async () => {
    const { report } = await setup();
    const table = parseCsv(await readFile(path.join(dir, 'season/2026-27-crosswalk.csv'), 'utf8'));
    expect(table[0]).toEqual([
      'sport',
      'our id',
      'school',
      'conference',
      'ESPN id',
      'confirm as',
      'confirmed',
    ]);
    const wku = table.find((r) => r[1] === 'wku');
    expect(wku).toEqual([
      'mbb',
      'wku',
      'Western Kentucky',
      'Conference USA',
      '98',
      'mbb:98',
      'yes',
    ]);
    const others = table.slice(1).filter((r) => r[1] !== 'wku');
    expect(others.length).toBeGreaterThan(5);
    expect(others.every((r) => r[6] === 'no')).toBe(true);
    const note = report.notes.find((n) => n.startsWith('Crosswalk:'));
    expect(note).toContain(`1 of ${table.length - 1} teams confirmed`);
    expect(note).toContain('season/2026-27-crosswalk.csv');
  });

  it('counts a team once its key is in config/teams.json, and says when all are confirmed', async () => {
    const first = await setup();
    const keys = parseCsv(await readFile(path.join(dir, 'season/2026-27-crosswalk.csv'), 'utf8'))
      .slice(1)
      .map((r) => r[5]!);
    const some = await setup({ ...config, confirmed: keys.slice(0, 3) });
    expect(some.report.notes.find((n) => n.startsWith('Crosswalk:'))).toMatch(
      /of \d+ teams confirmed/,
    );
    const all = await setup({ ...config, confirmed: keys });
    expect(all.report.notes).toContain(`Crosswalk: all ${keys.length} teams are confirmed`);
    expect(first.report.issues.map((i) => i.code)).not.toContain('crosswalk_unknown_confirmed');
  });

  it('warns about a confirmed key that matches no team', async () => {
    const { report } = await setup({ ...config, confirmed: ['mbb:99999'] });
    expect(report.issues.map((i) => i.message)).toContain(
      'config/teams.json confirms "mbb:99999", which is not a team in the season data',
    );
  });
});

describe('crosswalkReport', () => {
  const row = (id: string, espnId: string): CrosswalkRow => ({
    sport: 'mbb',
    id,
    school: id,
    conference: '',
    espnId,
    confirmAs: `mbb:${espnId}`,
    confirmed: false,
  });

  it('flags two of our teams tied to one ESPN team', () => {
    const { issues } = crosswalkReport({
      sport: 'mbb',
      rows: [row('a', '1'), row('b', '1'), row('c', '2')],
      config,
      season: '2026-27',
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain(
      'ESPN team 1 is tied to more than one of our teams (a, b)',
    );
  });

  it('only counts pins and confirmed keys as confirmed', () => {
    const teams = {
      x: { id: 'x', school: 'X', conference: null, sourceIds: { mbb: { espn: '7' } } },
    };
    const rows = crosswalkRows(teams as never, { ...config, pins: { 'mbb:7': 'x' } });
    expect(rows.map((r) => r.confirmed)).toEqual([true]);
  });
});
