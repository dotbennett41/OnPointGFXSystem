import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SeasonData } from '@extra-point/schema';
import { NOW, config, fakeClient, scope } from '../../shared/fake-espn.ts';
import { readJsonFile } from '../../shared/files.ts';
import { runSeason } from '../../season/run.ts';
import { parseCsv } from './csv.ts';

let dir: string;
let manualDir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'manual-'));
  manualDir = path.join(dir, 'manual');
  await mkdir(manualDir);
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const HEADER =
  'team,id,jersey,firstName,lastName,displayName,position,classYear,hometown,height,headshot,remove';

const setup = async (sport: 'mbb' | 'volleyball', csv: string | null) => {
  if (csv !== null) await writeFile(path.join(manualDir, `${sport}.csv`), csv);
  const result = await runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport,
    season: '2026-27',
    dataDir: path.join(dir, 'data'),
    manualDir,
    now: NOW,
  });
  const season = SeasonData.parse(await readJsonFile(path.join(dir, 'data/season/2026-27.json')));
  return { result, season };
};

describe('parseCsv', () => {
  it('reads quoted cells, doubled quotes, line breaks inside a cell and both line endings', () => {
    const text = 'a,b,c\r\n1,"two, with comma","say ""hi"""\n"x\ny",,3\n\n';
    expect(parseCsv(text)).toEqual([
      ['a', 'b', 'c'],
      ['1', 'two, with comma', 'say "hi"'],
      ['x\ny', '', '3'],
    ]);
  });

  it('drops the byte-order mark Excel adds, and blank lines', () => {
    expect(parseCsv('﻿team,id\n\nwku,1\n')).toEqual([
      ['team', 'id'],
      ['wku', '1'],
    ]);
  });
});

describe('manual roster CSV', () => {
  it('gives a sport with no ESPN roster its players, and the roster warning goes away', async () => {
    const before = await setup('volleyball', null);
    expect(before.result.report.issues.map((i) => i.code)).toContain('roster_manual');

    const csv = [
      HEADER,
      ',,7,Test,Setter,,S,JR,Nowhere KY,5-10,',
      'wku,,12,Sample,Libero,,L,FR,,,',
    ].join('\n');
    const { result, season } = await setup('volleyball', csv);
    expect(result.report.issues.map((i) => i.code)).not.toContain('roster_manual');
    const players = Object.values(season.players).filter(
      (p) => p.sport === 'volleyball' && p.teamId === 'wku',
    );
    expect(players.map((p) => p.displayName).sort()).toEqual(['Sample Libero', 'Test Setter']);
    const setter = players.find((p) => p.displayName === 'Test Setter');
    expect(setter).toMatchObject({
      id: 'wku-volleyball-m-test-setter',
      jersey: '7',
      position: 'S',
      classYear: 'JR',
      hometown: 'Nowhere KY',
      height: '5-10',
      prov: { source: 'manual' },
    });
    expect(result.report.notes.join('\n')).toContain('2 players added, 0 changed');
  });

  it('wins over ESPN for the cells it fills, and leaves the others alone', async () => {
    // Armelo Boone, #12, G, SO in ESPN's roster.
    const csv = [HEADER, 'wku,,,Armelo,Boone,,,,Louisville KY,,'].join('\n');
    const { season, result } = await setup('mbb', csv);
    const boone = season.players['wku-mbb-5313164'];
    expect(boone).toMatchObject({
      hometown: 'Louisville KY',
      jersey: '12',
      position: 'G',
      classYear: 'SO',
      prov: { source: 'espn+manual' },
    });
    expect(result.report.notes.join('\n')).toContain('0 players added, 1 changed');
  });

  it('finds a player by id, and a new name is used for the display name too', async () => {
    const csv = [HEADER, 'wku,wku-mbb-5460050,,Joe,Adebayo,,,,,'].join('\n');
    const { season } = await setup('mbb', csv);
    expect(season.players['wku-mbb-5460050']).toMatchObject({
      firstName: 'Joe',
      lastName: 'Adebayo',
      displayName: 'Joe Adebayo',
    });
  });

  it('matches by jersey number as a last resort, and says so', async () => {
    const csv = [HEADER, 'wku,,12,Armelo,Boon,,,,,,'].join('\n');
    const { season, result } = await setup('mbb', csv);
    expect(season.players['wku-mbb-5313164']?.displayName).toBe('Armelo Boon');
    const warning = result.report.issues.find((i) =>
      i.message.includes('matched Armelo Boone by jersey'),
    );
    expect(warning).toBeDefined();
  });

  it('skips a row it cannot use, says why, and carries on with the rest', async () => {
    const csv = [
      HEADER + ',notes',
      'nobody-fc,,3,Lost,Player,,,,,,,',
      'wku,wku-mbb-0,,Missing,Id,,,,,,,',
      'wku,,,,,,,,,,,',
      'wku,,33,Good,Row,,,,,,,',
    ].join('\n');
    const { season, result } = await setup('mbb', csv);
    const messages = result.report.issues.map((i) => i.message).join('\n');
    expect(messages).toContain('"nobody-fc" is not a team');
    expect(messages).toContain('no player has the id "wku-mbb-0"');
    expect(messages).toContain('the column "notes" is not used');
    expect(season.players['wku-mbb-m-good-row']?.jersey).toBe('33');
  });

  it('takes a player out when the row leaves the file, and changes nothing on a rerun', async () => {
    const one = [HEADER, 'wku,,5,Temp,Person,,,,,,'].join('\n');
    await setup('mbb', one);
    const again = await setup('mbb', one);
    expect(again.season.meta.version).toBe('2026-27-r1');
    const gone = await setup('mbb', HEADER);
    expect(gone.season.players['wku-mbb-m-temp-person']).toBeUndefined();
  });
});
