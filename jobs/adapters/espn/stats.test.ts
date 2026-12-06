import { describe, expect, it } from 'vitest';
import type { Player } from '@extra-point/schema';
import { fakeClient, fixture } from '../../shared/fake-espn.ts';
import { loadStatsConfig } from '../../shared/stats-config.ts';
import { athleteIdOf, collectStats, mapAthleteStats } from './stats.ts';

const player = (athleteId: string, name = 'A Player'): Player => ({
  id: `wku-mbb-${athleteId}`,
  teamId: 'wku',
  sport: 'mbb',
  season: '2026-27',
  firstName: 'A',
  lastName: 'Player',
  displayName: name,
  jersey: null,
  position: null,
  classYear: null,
  hometown: null,
  height: null,
  headshot: { cutout: null, original: null, source: null },
  prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
});

describe('stats config', () => {
  it('loads for the sports that have one, and rejects a leader that names a missing stat', async () => {
    for (const sport of ['mbb', 'wbb'] as const) {
      const config = await loadStatsConfig(sport);
      expect(config?.stats['ppg']?.from).toBe('offensive.avgPoints');
      expect(Object.keys(config?.leaders ?? {})).toContain('fgPct');
    }
    expect(await loadStatsConfig('volleyball')).toBeNull();
  });
});

describe('mapAthleteStats', () => {
  it('trims the float noise ESPN sends, to what each stat shows', async () => {
    const config = (await loadStatsConfig('mbb'))!;
    const raw = structuredClone(fixture('mbb-athlete-stats-5460050.json')) as {
      splits: { categories: { name: string; stats: { name: string; value: number }[] }[] };
    };
    const [category, name] = config.stats['tpPct']!.from.split('.');
    raw.splits.categories
      .find((c) => c.name === category)!
      .stats.find((st) => st.name === name)!.value = 66.66666865348816;
    expect(mapAthleteStats(raw, config, 'x')['tpPct']).toBe(66.7);
  });

  it('reads the recorded player into our keys, by category and name', async () => {
    const config = (await loadStatsConfig('mbb'))!;
    // Joseph Adebayo, recorded 2026-12-06: 10 points, 5 rebounds and 1 assist in 7 games.
    const stats = mapAthleteStats(fixture('mbb-athlete-stats-5460050.json'), config, 'x');
    expect(stats['gp']).toBe(7);
    expect(stats['pts']).toBe(10);
    expect(stats['reb']).toBe(5);
    expect(stats['ast']).toBe(1);
    expect(stats['ppg']).toBeCloseTo(1.43, 1);
    expect(stats['fgPct']).toBe(100);
    expect(stats['ftPct']).toBe(0);
    expect(stats['fgaPg']).toBeCloseTo(0.71, 1);
  });

  it('gives null for a stat ESPN does not carry, instead of failing the player', async () => {
    const config = (await loadStatsConfig('mbb'))!;
    const stats = mapAthleteStats({ splits: { categories: [] } }, config, 'x');
    expect(stats['ppg']).toBeNull();
    expect(Object.keys(stats)).toEqual(Object.keys(config.stats));
  });

  it('fails when the response is not the shape we know', async () => {
    const config = (await loadStatsConfig('mbb'))!;
    expect(() => mapAthleteStats({ splits: 5 }, config, 'x')).toThrow(/response shape changed/);
  });
});

describe('athleteIdOf', () => {
  it('takes ESPN’s id from the end of ours', () => {
    expect(athleteIdOf(player('5460050'))).toBe('5460050');
    expect(athleteIdOf({ id: 'odd', teamId: 'wku', sport: 'mbb' })).toBeNull();
  });
});

describe('collectStats', () => {
  const run = async (players: Player[], options: Parameters<typeof fakeClient>[0] = {}) =>
    collectStats(fakeClient(options), {
      sport: 'mbb',
      season: '2026-27',
      players,
      config: (await loadStatsConfig('mbb'))!,
      fetchedAt: '2026-12-05T15:00:00.000Z',
    });

  it('makes one season line per player', async () => {
    const result = await run([player('5460050'), player('5313164')]);
    expect(result.lines).toHaveLength(2);
    expect(result.lines[0]).toMatchObject({
      subject: { kind: 'player', id: 'wku-mbb-5460050' },
      sport: 'mbb',
      scope: 'season',
      gameId: null,
    });
    expect(result.warnings).toEqual([]);
  });

  it('treats a player who has not played as nothing to report, not a failure', async () => {
    const result = await run([player('5460050'), player('1')], { noStatsFor: ['1'] });
    expect(result.lines).toHaveLength(1);
    expect(result.noStats).toBe(1);
    expect(result.warnings).toEqual([]);
  });

  it('warns about a player that failed and keeps the rest', async () => {
    const result = await run([player('5460050'), player('2', 'Dee Two')], { failStatsFor: ['2'] });
    expect(result.lines).toHaveLength(1);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('Dee Two');
  });
});
