import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StatLine } from '@extra-point/schema';
import {
  cardStatKeys,
  groupForPosition,
  loadStatsConfig,
} from '../../../../jobs/shared/stats-config.ts';
import { prov } from '../case-data.ts';
import { cardKeys, formatStat, statGroup, statRows, type CardStatsConfig } from './stats.ts';

const config = (sport: string): CardStatsConfig =>
  JSON.parse(
    readFileSync(new URL(`../../../../config/stats/${sport}.json`, import.meta.url), 'utf8'),
  );
const line = (stats: StatLine['stats']): StatLine => ({
  subject: { kind: 'player', id: 'p' },
  sport: 'mbb',
  scope: 'season',
  gameId: null,
  stats,
  prov,
});

describe('formatStat', () => {
  it('prints each format, and nothing for a missing value', () => {
    expect(formatStat({ label: '', short: '', format: 'int' }, 17.6)).toBe('18');
    expect(formatStat({ label: '', short: '', format: 'dec1' }, 18.44)).toBe('18.4');
    expect(formatStat({ label: '', short: '', format: 'dec2' }, 3.5)).toBe('3.50');
    expect(formatStat({ label: '', short: '', format: 'pct1' }, 47.31)).toBe('47.3%');
    expect(formatStat({ label: '', short: '', format: 'text' }, '7-14')).toBe('7-14');
    expect(formatStat({ label: '', short: '', format: 'int' }, null)).toBeNull();
    expect(formatStat({ label: '', short: '', format: 'int' }, undefined)).toBeNull();
    expect(formatStat({ label: '', short: '', format: 'int' }, '')).toBeNull();
    // Zero is a value, not a missing one.
    expect(formatStat({ label: '', short: '', format: 'int' }, 0)).toBe('0');
  });
});

describe('statGroup and cardKeys agree with the jobs', () => {
  it('for every sport that has a stats config', async () => {
    for (const sport of ['mbb', 'wbb', 'football'] as const) {
      const jobs = (await loadStatsConfig(sport))!;
      const mine = config(sport);
      for (const position of [null, 'G', 'QB', 'PK', 'P', 'WR', 'OL', 'LB', ' te ', 'CB']) {
        expect(statGroup(mine, position)).toBe(groupForPosition(jobs, position));
      }
      for (const group of [...Object.keys(jobs.cards), 'nope', null]) {
        for (const scope of ['season', 'game'] as const)
          expect(cardKeys(mine, group, scope)).toEqual(cardStatKeys(jobs, group, scope));
      }
    }
  });
});

describe('statRows', () => {
  const mbb = config('mbb');
  const football = config('football');

  it("takes the group's key stats in order, up to the count", () => {
    const rows = statRows(
      mbb,
      'G',
      'season',
      line({ ppg: 18.4, rpg: 6.2, apg: 4.1, fgPct: 47.3, spg: 1.6 }),
      3,
    );
    expect(rows).toEqual([
      { label: 'PPG', value: '18.4' },
      { label: 'RPG', value: '6.2' },
      { label: 'APG', value: '4.1' },
    ]);
  });

  it('skips a stat the player does not have and takes the next one', () => {
    const rows = statRows(mbb, 'G', 'season', line({ ppg: 9, rpg: 3, apg: null, fgPct: 41 }), 4);
    expect(rows.map((r) => r.label)).toEqual(['PPG', 'RPG', 'FG%']);
  });

  it('uses the game stats for a game', () => {
    const rows = statRows(mbb, 'G', 'game', line({ pts: 24, reb: 7, fg: '9-16' }), 4);
    expect(rows).toEqual([
      { label: 'PTS', value: '24' },
      { label: 'REB', value: '7' },
      { label: 'FG', value: '9-16' },
    ]);
  });

  it('picks football stats by position, and none for a position with no group', () => {
    const stats = { passYds: 2000, rushYds: 300, fgMade: 12, rec: 4 };
    expect(statRows(football, 'QB', 'season', line(stats), 2).map((r) => r.label)).toEqual([
      'PASS YDS',
      'RUSH YDS',
    ]);
    expect(statRows(football, 'PK', 'season', line(stats), 2).map((r) => r.label)).toEqual(['FGM']);
    expect(statRows(football, 'OL', 'season', line(stats), 4)).toEqual([]);
    expect(statRows(football, null, 'season', line(stats), 4)).toEqual([]);
  });

  it('is empty without a line', () => {
    expect(statRows(mbb, 'G', 'season', null, 4)).toEqual([]);
  });
});
