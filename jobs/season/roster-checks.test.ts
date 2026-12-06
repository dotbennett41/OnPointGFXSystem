import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SeasonData, type Player } from '@extra-point/schema';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import { config, fakeClient, nowFor, scope } from '../shared/fake-espn.ts';
import { readJsonFile } from '../shared/files.ts';
import { duplicatePlayers } from './roster.ts';
import { runSeason } from './run.ts';

let dir: string;
let manualDir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'roster-checks-'));
  manualDir = path.join(dir, 'manual');
  await mkdir(manualDir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const setup = async (sport: EspnSport & ('mbb' | 'football' | 'baseball' | 'softball')) => {
  const { report } = await runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport,
    season: '2026-27',
    dataDir: path.join(dir, 'data'),
    manualDir,
    now: nowFor(sport),
  });
  const season = SeasonData.parse(await readJsonFile(path.join(dir, 'data/season/2026-27.json')));
  return { report, season };
};
const codes = (r: { issues: { code: string }[] }) => r.issues.map((i) => i.code);

describe('a roster ESPN has not updated for the season', () => {
  for (const sport of ['baseball', 'softball'] as const) {
    it(`${sport}: says the roster is last season's and where to fix it`, async () => {
      const { report } = await setup(sport);
      const stale = report.issues.find((i) => i.code === 'roster_stale');
      expect(stale?.severity).toBe('warning');
      expect(stale?.message).toContain("ESPN's Western Kentucky roster");
      expect(stale?.message).toContain('belong to 2025-26, not 2026-27');
      expect(stale?.message).toContain(`config/manual/${sport}.csv`);
      expect(stale?.message).toContain('"rosters": "manual"');
      expect(stale?.entity).toBe('teams.wku');
    });
  }

  it('is quiet for a roster that is for the season', async () => {
    for (const sport of ['mbb', 'football'] as const) {
      const { report } = await setup(sport);
      expect(codes(report)).not.toContain('roster_stale');
    }
  });

  it('leaves out the position ESPN fills in when nobody has entered one', async () => {
    const { season } = await setup('baseball');
    const wku = Object.values(season.players).filter((p) => p.teamId === 'wku');
    expect(wku.length).toBe(100);
    expect(wku.every((p) => p.position === null)).toBe(true);
    // A real position is kept.
    const mbb = await setup('mbb');
    expect(mbb.season.players['wku-mbb-5313164']?.position).toBe('G');
  });
});

describe('people listed twice', () => {
  it('names them in one warning (the baseball roster lists Evan Acosta twice)', async () => {
    const { report } = await setup('baseball');
    const twice = report.issues.find((i) => i.code === 'roster_duplicates');
    expect(twice?.message).toMatch(/Western Kentucky lists \d+ people twice: .*Evan Acosta/);
    expect(twice?.message).toContain('remove row');
  });

  it('is quiet for a clean roster', async () => {
    expect(codes((await setup('mbb')).report)).not.toContain('roster_duplicates');
  });

  const player = (
    id: string,
    first: string,
    last: string,
    display = `${first} ${last}`,
  ): Player => ({
    id,
    teamId: 'wku',
    sport: 'softball',
    season: '2026-27',
    firstName: first,
    lastName: last,
    displayName: display,
    jersey: null,
    position: null,
    classYear: null,
    hometown: null,
    height: null,
    headshot: { cutout: null, original: null, source: null },
    prov: { source: 'espn', fetchedAt: '2026-12-06T00:00:00.000Z' },
  });

  it('counts an initial plus the last name as the same person, and nothing looser', () => {
    const roster = [
      player('a', 'K.', 'Aikey'),
      player('b', 'Kelsey', 'Aikey'),
      player('c', 'Kayla', 'Aikey'),
      player('d', 'Taylor', 'Davis'),
      player('e', 'Tyler', 'Davis'),
    ];
    const names = duplicatePlayers(roster).map(([x, y]) => `${x.id}${y.id}`);
    // K. matches both Kelsey and Kayla, which is right: it cannot tell which. Taylor and Tyler
    // are different people.
    expect(names.sort()).toEqual(['ab', 'ac']);
  });
});

describe('taking a player off the roster in the manual CSV', () => {
  const HEADER =
    'team,id,jersey,firstName,lastName,displayName,position,classYear,hometown,height,headshot,remove';

  it('removes the matched player, counts it, and says when nobody matches', async () => {
    await writeFile(
      path.join(manualDir, 'mbb.csv'),
      [HEADER, 'wku,wku-mbb-5313164,,,,,,,,,,yes', 'wku,,,Nobody,Here,,,,,,,x'].join('\n'),
    );
    const { report, season } = await setup('mbb');
    expect(season.players['wku-mbb-5313164']).toBeUndefined();
    expect(season.players['wku-mbb-5460050']).toBeDefined();
    expect(report.notes.join('\n')).toContain('0 players added, 0 changed, 1 removed');
    expect(report.issues.map((i) => i.message).join('\n')).toContain(
      'nobody on the roster matches, so there is no one to remove',
    );
  });
});
