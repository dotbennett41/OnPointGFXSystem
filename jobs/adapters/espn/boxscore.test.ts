import { describe, expect, it } from 'vitest';
import type { Player } from '@extra-point/schema';
import { fixture } from '../../shared/fake-espn.ts';
import { loadStatsConfig } from '../../shared/stats-config.ts';
import { mapBoxScore } from './boxscore.ts';

const FETCHED = '2026-12-06T15:00:00.000Z';
const known = (id: string, teamId: string, sport: Player['sport']): Player => ({
  id,
  teamId,
  sport,
  season: '2026-27',
  firstName: 'A',
  lastName: 'Player',
  displayName: 'A Player',
  jersey: '1',
  position: 'QB',
  classYear: null,
  hometown: null,
  height: null,
  headshot: { cutout: null, original: null, source: null },
  prov: { source: 'espn', fetchedAt: FETCHED },
});

const options = (sport: Player['sport'], crosswalk: Record<string, string>, players: Player[]) => ({
  sport,
  season: '2026-27',
  gameId: `${sport}-test-game`,
  crosswalk,
  knownPlayers: Object.fromEntries(players.map((p) => [p.id, p])),
  fetchedAt: FETCHED,
});

describe('mapBoxScore, basketball', () => {
  // WKU against Belmont, 2026-12-01 (recorded 2026-12-06).
  const crosswalk = { '98': 'wku', '2057': 'belmont' };
  const run = async (players: Player[] = []) =>
    mapBoxScore(
      fixture('mbb-boxscore-401920762.json'),
      {
        ...options('mbb', crosswalk, players),
        config: (await loadStatsConfig('mbb'))!,
      },
      'box',
    );

  it("reads a player's line by the column labels, as strings where ESPN prints a pair", async () => {
    const { lines } = await run();
    const dillon = lines.find((l) => l.subject.id === 'belmont-mbb-5241333')!;
    expect(dillon.scope).toBe('game');
    expect(dillon.gameId).toBe('mbb-test-game');
    expect(dillon.stats).toMatchObject({
      min: 32,
      pts: 15,
      fg: '6-12',
      tp: '3-7',
      ft: '0-1',
      reb: 5,
      ast: 2,
      tov: 1,
      stl: 1,
      blk: 1,
      oreb: 2,
      dreb: 3,
      pf: 1,
    });
    const erkins = lines.find((l) => l.subject.id === 'wku-mbb-5312342')!;
    expect(erkins.stats).toMatchObject({ pts: 8, fg: '2-7', ft: '3-4', reb: 3 });
  });

  it('skips players who did not play, and counts them', async () => {
    const { lines, didNotPlay } = await run();
    expect(lines.some((l) => l.subject.id === 'wku-mbb-0')).toBe(false);
    expect(didNotPlay).toBeGreaterThan(5);
    // Every line has real minutes.
    for (const line of lines) expect(line.stats['min']).not.toBeNull();
  });

  it('makes a guest of anyone the season data does not have, and keeps known players out of guests', async () => {
    const wku = known('wku-mbb-5312342', 'wku', 'mbb');
    const { guests, lines } = await run([wku]);
    expect(guests['wku-mbb-5312342']).toBeUndefined();
    const dillon = guests['belmont-mbb-5241333']!;
    expect(dillon).toMatchObject({
      teamId: 'belmont',
      sport: 'mbb',
      season: '2026-27',
      firstName: 'Eoin',
      lastName: 'Dillon',
      displayName: 'Eoin Dillon',
      position: expect.any(String),
    });
    expect(dillon.headshot).toEqual({ cutout: null, original: null, source: null });
    // A line for every player who played, known or guest.
    expect(Object.keys(guests).length).toBe(lines.length - 1);
  });

  it('leaves out a team that is not in the crosswalk, with a warning', async () => {
    const result = await mapBoxScore(
      fixture('mbb-boxscore-401920762.json'),
      {
        ...options('mbb', { '98': 'wku' }, []),
        config: (await loadStatsConfig('mbb'))!,
      },
      'box',
    );
    expect(result.warnings.join(' ')).toContain('Belmont');
    expect(result.lines.every((l) => l.subject.id.startsWith('wku-'))).toBe(true);
  });

  it("reads the women's box score the same way", async () => {
    const result = mapBoxScore(
      fixture('wbb-boxscore-401927960.json'),
      {
        ...options('wbb', { '98': 'wku', '2413': 'morehead-state' }, []),
        config: (await loadStatsConfig('wbb'))!,
      },
      'box',
    );
    expect(result.warnings).toEqual([]);
    expect(result.lines.length).toBeGreaterThan(14);
    const total = result.lines
      .filter((l) => l.subject.id.startsWith('wku-'))
      .reduce((n, l) => n + (l.stats['pts'] as number), 0);
    expect(total).toBeGreaterThan(40);
  });

  it('gives nothing, and no warning, for a game with no box score yet', async () => {
    const result = mapBoxScore(
      { boxscore: {}, header: {} },
      { ...options('mbb', {}, []), config: (await loadStatsConfig('mbb'))! },
      'box',
    );
    expect(result).toEqual({ lines: [], guests: {}, didNotPlay: 0, warnings: [] });
  });

  it('fails loudly, naming the endpoint, when ESPN changes the shape', async () => {
    expect(() =>
      mapBoxScore(
        { boxscore: { players: [{ team: {} }] } },
        { ...options('mbb', {}, []), config: {} as never },
        'the-box-url',
      ),
    ).toThrow(/the-box-url/);
  });
});

describe('mapBoxScore, football', () => {
  // WKU against Kennesaw State, 2026-11-28 (recorded 2026-12-06).
  const crosswalk = { '98': 'wku', '338': 'kennesaw-state' };
  const run = async () =>
    mapBoxScore(
      fixture('football-boxscore-401870804.json'),
      { ...options('football', crosswalk, []), config: (await loadStatsConfig('football'))! },
      'box',
    );

  it("merges a player's rows across categories into one line", async () => {
    const { lines } = await run();
    const glenn = lines.filter((l) => l.subject.id === 'wku-football-4920158');
    expect(glenn).toHaveLength(1);
    expect(glenn[0]!.stats).toMatchObject({
      passCmpAtt: '25/34',
      passYds: 265,
      passTd: 2,
      passInt: 0,
      qbr: 58.4,
      rushAtt: 31,
      rushYds: 128,
      rushYpc: 4.1,
      rushTd: 1,
      rushLong: 34,
    });
  });

  it('keeps the same column in different categories apart: YDS is passing, rushing and receiving', async () => {
    const { lines } = await run();
    const varnes = lines.find((l) => l.subject.id === 'kennesaw-state-football-5382898')!;
    expect(varnes.stats['passYds']).toBe(311);
    expect(varnes.stats['rushYds'] ?? null).not.toBe(311);
    const gary = lines.find((l) => l.subject.id === 'kennesaw-state-football-5081089')!;
    expect(gary.stats).toMatchObject({ rec: 9, recYds: 166, recTd: 2, recLong: 52 });
    expect(gary.stats['passYds']).toBeNull();
  });

  it('is null, not zero, for a category the player has no row in', async () => {
    const { lines } = await run();
    const kicker = lines.find((l) => l.subject.id === 'wku-football-5394214')!;
    expect(kicker.stats).toMatchObject({
      fgMadeAtt: '1/1',
      fgPct: 100,
      fgLong: 31,
      xpMadeAtt: '4/4',
      kickPts: 7,
    });
    expect(kicker.stats['rushYds']).toBeNull();
    expect(kicker.stats['tackles']).toBeNull();
  });

  it('reads defense, including half sacks, and punting columns with spaces in the label', async () => {
    const { lines } = await run();
    const wester = lines.find((l) => l.subject.id === 'wku-football-4799985')!;
    expect(wester.stats).toMatchObject({
      tackles: 9,
      solo: 5,
      sacks: 2,
      tfl: 2.5,
      pbu: 0,
      qbHurries: 0,
    });
    const punter = lines.find((l) => l.subject.id === 'wku-football-4806380')!;
    expect(punter.stats).toMatchObject({
      punts: 5,
      puntYds: 221,
      puntAvg: 44.2,
      puntIn20: 1,
      puntLong: 54,
    });
  });

  it('skips the Team row at the end of each group', async () => {
    const { lines, guests } = await run();
    expect(lines.some((l) => l.subject.id.includes('-109170'))).toBe(false);
    expect(Object.keys(guests).some((id) => id.includes('-109170'))).toBe(false);
  });

  it('makes football guests with no position, because the box score has none', async () => {
    const { guests } = await run();
    const varnes = guests['kennesaw-state-football-5382898']!;
    expect(varnes).toMatchObject({
      firstName: 'Landon',
      lastName: 'Varnes',
      jersey: expect.any(String),
      position: null,
    });
  });
});
