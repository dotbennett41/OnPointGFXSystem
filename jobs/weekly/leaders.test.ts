import { describe, expect, it } from 'vitest';
import type { Player, StatLine } from '@extra-point/schema';
import { loadStatsConfig } from '../shared/stats-config.ts';
import { buildLeaders } from './leaders.ts';

const prov = { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' };
const player = (id: string, teamId: string, name: string): Player => ({
  id,
  teamId,
  sport: 'mbb',
  season: '2026-27',
  firstName: name,
  lastName: 'X',
  displayName: name,
  jersey: null,
  position: null,
  classYear: null,
  hometown: null,
  height: null,
  headshot: { cutout: null, original: null, source: null },
  prov,
});
const line = (id: string, stats: Record<string, number | null>): StatLine => ({
  subject: { kind: 'player', id },
  sport: 'mbb',
  scope: 'season',
  gameId: null,
  stats: { gp: 8, ...stats },
  prov,
});

const players = Object.fromEntries(
  [
    player('a', 'wku', 'Ann'),
    player('b', 'wku', 'Bea'),
    player('c', 'liberty', 'Cy'),
    player('d', 'liberty', 'Di'),
    player('e', 'liberty', 'Ed'),
  ].map((p) => [p.id, p]),
);

describe('buildLeaders', () => {
  const run = async (lines: StatLine[], categories = ['ppg', 'fgPct']) =>
    buildLeaders({
      sport: 'mbb',
      config: (await loadStatsConfig('mbb'))!,
      categories,
      lines,
      players,
      homeTeamId: 'wku',
      asOf: '2026-12-05T15:00:00.000Z',
    });

  it('lists the team and the conference separately, highest first', async () => {
    const { leaders } = await run(
      [
        line('a', { ppg: 12.5 }),
        line('b', { ppg: 18 }),
        line('c', { ppg: 21.3 }),
        line('d', { ppg: 4 }),
      ],
      ['ppg'],
    );
    const team = leaders.find((l) => l.scope === 'team');
    const conference = leaders.find((l) => l.scope === 'conference');
    expect(team?.rows).toEqual([
      { subjectId: 'b', value: 18 },
      { subjectId: 'a', value: 12.5 },
    ]);
    expect(conference?.rows.map((r) => r.subjectId)).toEqual(['c', 'b', 'a', 'd']);
    expect(conference).toMatchObject({ sport: 'mbb', category: 'ppg' });
  });

  it('keeps a non-conference opponent out of the conference list, but not out of the lines', async () => {
    // Stats are collected for everyone WKU plays when `rosterTeams` is "schedule". Only the
    // conference's players are in the conference list.
    const result = await buildLeaders({
      sport: 'mbb',
      config: (await loadStatsConfig('mbb'))!,
      categories: ['ppg'],
      lines: [line('a', { ppg: 12.5 }), line('b', { ppg: 18 }), line('c', { ppg: 40 })],
      players,
      homeTeamId: 'wku',
      inConference: (teamId) => teamId !== 'liberty',
      asOf: '2026-12-05T15:00:00.000Z',
    });
    const conference = result.leaders.find((l) => l.scope === 'conference');
    expect(conference?.rows.map((r) => r.subjectId)).toEqual(['b', 'a']);
  });

  it('leaves out a player who has not played, and one with no value', async () => {
    const { leaders } = await run(
      [line('a', { ppg: 30, gp: 0 }), line('b', { ppg: null }), line('c', { ppg: 5 })],
      ['ppg'],
    );
    expect(leaders.find((l) => l.scope === 'conference')?.rows.map((r) => r.subjectId)).toEqual([
      'c',
    ]);
    // WKU has nobody eligible, so it has no team list rather than an empty one.
    expect(leaders.find((l) => l.scope === 'team')).toBeUndefined();
  });

  it('keeps a one-shot shooter off the percentage list until enough attempts', async () => {
    const { leaders } = await run(
      [
        line('a', { fgPct: 100, fgaPg: 0.7 }),
        line('b', { fgPct: 52.1, fgaPg: 8.4 }),
        line('c', { fgPct: 48, fgaPg: 3 }),
      ],
      ['fgPct'],
    );
    expect(leaders.find((l) => l.scope === 'conference')?.rows.map((r) => r.subjectId)).toEqual([
      'b',
      'c',
    ]);
  });

  it('shows ten at most, ties in a fixed order, and reports an unknown category', async () => {
    const many = ['a', 'b', 'c', 'd', 'e'].flatMap((id) => [line(id, { ppg: 10 })]);
    const { leaders, unknown } = await run(many, ['ppg', 'nope']);
    expect(unknown).toEqual(['nope']);
    // All tied at 10: alphabetical by name, Ann first.
    expect(leaders.find((l) => l.scope === 'conference')?.rows[0]?.subjectId).toBe('a');
    const lots = Array.from({ length: 14 }, (_, i) => `p${i}`);
    const big = buildLeaders({
      sport: 'mbb',
      config: (await loadStatsConfig('mbb'))!,
      categories: ['ppg'],
      lines: lots.map((id, i) => line(id, { ppg: i })),
      players: Object.fromEntries(lots.map((id) => [id, player(id, 'liberty', id)])),
      homeTeamId: 'wku',
      asOf: '2026-12-05T15:00:00.000Z',
    });
    expect(big.leaders[0]?.rows).toHaveLength(10);
    expect(big.leaders[0]?.rows[0]?.value).toBe(13);
  });
});
