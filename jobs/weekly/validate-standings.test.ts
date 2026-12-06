import { describe, expect, it } from 'vitest';
import type { SeasonData, Standings } from '@extra-point/schema';
import { validateStandings } from './validate.ts';

const wl = (wins: number, losses: number) => ({ wins, losses, ties: null });
const team = (id: string, conference: string | null) =>
  [
    id,
    {
      id,
      school: id.toUpperCase(),
      shortName: id,
      abbrev: id,
      mascot: null,
      conference,
      colors: { primary: null, secondary: null },
      logos: { primary: null, onDark: null, onLight: null },
      sourceIds: {},
      prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
    },
  ] as const;
const season = {
  meta: {} as SeasonData['meta'],
  teams: Object.fromEntries([
    team('wku', 'CUSA'),
    team('lib', 'CUSA'),
    team('mtsu', 'CUSA'),
    team('osu', null),
  ]),
  players: {},
} as SeasonData;

const table = (
  rows: [string, ReturnType<typeof wl>, ReturnType<typeof wl> | null][],
): Standings => ({
  sport: 'mbb',
  conference: 'CUSA',
  asOf: '2026-12-05T15:00:00.000Z',
  rows: rows.map(([teamId, overall, conference], i) => ({
    teamId,
    rank: i + 1,
    overall,
    conference,
    gamesBack: null,
    points: null,
  })),
  prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
});
const check = (s: Standings) => validateStandings({ standings: s, homeTeamId: 'wku', season });
const codes = (s: Standings) => check(s).map((i) => i.code);

describe('validateStandings', () => {
  it('passes a table that adds up', () => {
    const ok = table([
      ['wku', wl(8, 2), wl(3, 0)],
      ['lib', wl(6, 4), wl(2, 1)],
      ['mtsu', wl(4, 6), wl(0, 4)],
    ]);
    expect(check(ok)).toEqual([]);
  });

  it('says when conference wins and losses are not equal and every team is there', () => {
    const bad = table([
      ['wku', wl(8, 2), wl(3, 0)],
      ['lib', wl(6, 4), wl(2, 1)],
      ['mtsu', wl(4, 6), wl(0, 2)],
    ]);
    const [issue] = check(bad);
    expect(issue?.code).toBe('standings_unbalanced');
    expect(issue?.severity).toBe('warning');
    expect(issue?.message).toContain('5 conference wins but 3 losses');
  });

  it('has nothing to compare in a table of one team', () => {
    expect(codes(table([['wku', wl(8, 2), wl(3, 0)]]))).toEqual([]);
  });

  it('stays quiet about balance when a row has no conference record (volleyball)', () => {
    const overall = table([
      ['wku', wl(25, 6), null],
      ['lib', wl(19, 12), null],
      ['mtsu', wl(18, 11), null],
    ]);
    expect(codes(overall)).toEqual([]);
  });

  it('flags a team with more conference games than games', () => {
    const impossible = table([
      ['wku', wl(2, 1), wl(5, 0)],
      ['lib', wl(6, 4), wl(0, 5)],
      ['mtsu', wl(4, 6), wl(0, 0)],
    ]);
    expect(codes(impossible)).toContain('standings_row_impossible');
  });

  it('flags a table that leaves WKU out', () => {
    expect(codes(table([['lib', wl(6, 4), wl(0, 0)]]))).toContain('standings_no_home');
  });
});
