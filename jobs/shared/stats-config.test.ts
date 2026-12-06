import { describe, expect, it } from 'vitest';
import { fixture } from './fake-espn.ts';
import { mapAthleteStats } from '../adapters/espn/stats.ts';
import {
  cardStatKeys,
  checkStatsConfig,
  groupForPosition,
  loadStatsConfig,
  StatsConfig,
} from './stats-config.ts';

describe('the key stats for cards', () => {
  it('loads for basketball and football, every card key pointing at a real stat', async () => {
    for (const sport of ['mbb', 'wbb', 'football'] as const) {
      const config = (await loadStatsConfig(sport))!;
      for (const [group, card] of Object.entries(config.cards)) {
        expect(card.season.length, `${sport} ${group} season`).toBeGreaterThanOrEqual(4);
        expect(card.game.length, `${sport} ${group} game`).toBeGreaterThanOrEqual(4);
      }
    }
  });

  it('gives basketball one list for everybody', async () => {
    const config = (await loadStatsConfig('mbb'))!;
    expect(groupForPosition(config, 'G')).toBe('all');
    expect(groupForPosition(config, null)).toBe('all');
    expect(cardStatKeys(config, 'all', 'season').slice(0, 3)).toEqual(['ppg', 'rpg', 'apg']);
    expect(cardStatKeys(config, 'all', 'game').slice(0, 3)).toEqual(['pts', 'reb', 'ast']);
  });

  it('sorts football players into groups by roster position', async () => {
    const config = (await loadStatsConfig('football'))!;
    const group = (position: string | null) => groupForPosition(config, position);
    expect(group('QB')).toBe('QB');
    expect(group('wr')).toBe('WR_TE');
    expect(group('TE')).toBe('WR_TE');
    expect(group('FB')).toBe('RB');
    expect(group('LB')).toBe('DEF');
    expect(group('S')).toBe('DEF');
    expect(group('PK')).toBe('K');
    expect(group('P')).toBe('P');
    // No stat row for these: the card shows its missing-stats fallback.
    expect(group('OL')).toBeNull();
    expect(group('LS')).toBeNull();
    expect(group(null)).toBeNull();
    expect(cardStatKeys(config, group('OL'), 'season')).toEqual([]);
  });

  it('every roster position the real data has is either in a group or deliberately left out', async () => {
    const config = (await loadStatsConfig('football'))!;
    const seen = [
      'OL',
      'WR',
      'LB',
      'DL',
      'S',
      'RB',
      'CB',
      'TE',
      'DB',
      'DE',
      'QB',
      'DT',
      'PK',
      'LS',
      'P',
      'NT',
    ];
    const left = seen.filter((position) => groupForPosition(config, position) === null);
    expect(left).toEqual(['OL', 'LS']);
  });

  it('marks the stats where lower wins', async () => {
    const basketball = (await loadStatsConfig('mbb'))!;
    expect(basketball.stats['topg']?.better).toBe('low');
    expect(basketball.stats['ppg']?.better).toBe('high');
    expect(basketball.gameStats['tov']?.better).toBe('low');
    const football = (await loadStatsConfig('football'))!;
    expect(football.stats['passInt']?.better).toBe('low');
    expect(football.gameStats['passInt']?.better).toBe('low');
    expect(football.gameStats['fumLost']?.better).toBe('low');
    expect(football.gameStats['passYds']?.better).toBe('high');
  });

  it("does not call ESPN's QBR the passer rating", async () => {
    const config = (await loadStatsConfig('football'))!;
    expect(config.gameStats['qbr']?.label).toContain('not passer rating');
    for (const group of Object.values(config.cards)) expect(group.game).not.toContain('qbr');
  });

  it('reads the recorded kicker and punter season stats', async () => {
    const config = (await loadStatsConfig('football'))!;
    // Karl Campbell and Jackson Smith, recorded 2026-12-06.
    const kicker = mapAthleteStats(fixture('football-athlete-stats-5394214.json'), config, 'x');
    expect(kicker['fgMade']).toBe(11);
    expect(kicker['fgAtt']).toBe(14);
    expect(kicker['fgPct']).toBe(78.6);
    expect(kicker['xpMade']).toBe(32);
    expect(kicker['xpAtt']).toBe(32);
    expect(kicker['fgLong']).toBeGreaterThan(30);
    expect(kicker['kickPts']).toBe(11 * 3 + 32);
    expect(kicker['punts']).toBeNull();
    const punter = mapAthleteStats(fixture('football-athlete-stats-4806380.json'), config, 'x');
    expect(punter['punts']).toBe(60);
    expect(punter['puntYds']).toBe(2593);
    expect(punter['puntAvg']).toBe(43.2);
    expect(punter['puntIn20']).toBe(13);
    expect(punter['puntLong']).toBe(64);
    expect(punter['fgMade']).toBeNull();
  });
});

describe('a config with a bad card', () => {
  const base = {
    stats: { a: { label: 'A', short: 'A', format: 'int', from: 'x.a' } },
    gameStats: { g: { label: 'G', short: 'G', format: 'text', from: 'stats.G' } },
    groups: { QB: { label: 'Quarterbacks', positions: ['QB'] } },
    cards: { QB: { season: ['a'], game: ['g'] } },
    leaders: {},
  };
  const problem = (change: Record<string, unknown>) => {
    try {
      checkStatsConfig(StatsConfig.parse({ ...base, ...change }));
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  };

  it('passes when every key is real', () => {
    expect(problem({})).toBeNull();
  });

  it('defaults to nothing, so a sport with only season stats still loads', () => {
    const config = StatsConfig.parse({ stats: base.stats, leaders: {} });
    expect(config.cards).toEqual({});
    expect(config.groups).toEqual({});
    expect(config.stats['a']?.better).toBe('high');
    expect(() => checkStatsConfig(config)).not.toThrow();
  });

  it('rejects a card that names a missing season stat or game stat', () => {
    expect(problem({ cards: { QB: { season: ['nope'], game: ['g'] } } })).toContain(
      'unknown stat "nope"',
    );
    expect(problem({ cards: { QB: { season: ['a'], game: ['nope'] } } })).toContain(
      'unknown game stat "nope"',
    );
  });

  it('rejects a card for a group that does not exist, and a group with no card', () => {
    expect(problem({ cards: { RB: { season: ['a'], game: ['g'] } } })).toContain(
      'unknown group "RB"',
    );
    const two = { ...base.groups, RB: { label: 'Running backs', positions: ['RB'] } };
    expect(problem({ groups: two })).toContain('nothing for the group "RB"');
  });

  it('rejects a position that is in two groups', () => {
    const twice = { ...base.groups, RB: { label: 'Running backs', positions: ['QB'] } };
    expect(problem({ groups: twice, cards: { ...base.cards, RB: base.cards.QB } })).toContain(
      'position QB is in both',
    );
  });

  it('rejects a game stat whose source is not group.COLUMN, and accepts labels with spaces and slashes', () => {
    const bad = { g: { label: 'G', short: 'G', format: 'int', from: 'nodot' } };
    expect(problem({ gameStats: bad })).toContain('group.COLUMN');
    const ok = {
      g: { label: 'A', short: 'A', format: 'text', from: 'passing.C/ATT' },
      h: { label: 'B', short: 'B', format: 'int', from: 'defensive.QB HUR' },
    };
    expect(problem({ gameStats: ok })).toBeNull();
  });
});
