import type { Game } from '@extra-point/schema';
import { describe, expect, it } from 'vitest';
import { finalScoreFromGame, formatWhen, statusLabel } from './from-schema.ts';
import { caseTeams } from '../cases.ts';

const prov = { source: 'espn' as const, fetchedAt: '2026-12-05T15:00:00.000Z' };
const periods = (n: number) => Array.from({ length: n }, () => ({ home: 1, away: 1 }));
const game = (over: Partial<Game>): Game => ({
  id: 'g',
  sport: 'mbb',
  date: '2026-12-05T00:00:00.000Z',
  status: 'final',
  score: { home: 2, away: 1 },
  periods: periods(2),
  venue: null,
  broadcast: null,
  conferenceGame: null,
  homeTeamId: 'wku',
  awayTeamId: 'liberty',
  prov,
  ...over,
});

describe('statusLabel', () => {
  const cases: [string, Partial<Game>, string][] = [
    ['basketball in regulation', { sport: 'mbb', periods: periods(2) }, 'FINAL'],
    ['women’s basketball in regulation', { sport: 'wbb', periods: periods(4) }, 'FINAL'],
    ['one overtime', { sport: 'mbb', periods: periods(3) }, 'FINAL/OT'],
    ['two overtimes', { sport: 'mbb', periods: periods(4) }, 'FINAL/2OT'],
    ['football overtime', { sport: 'football', periods: periods(5) }, 'FINAL/OT'],
    ['nine innings', { sport: 'baseball', periods: periods(9) }, 'FINAL'],
    ['extra innings', { sport: 'baseball', periods: periods(12) }, 'FINAL/12'],
    ['a shortened seven-inning softball game', { sport: 'softball', periods: periods(7) }, 'FINAL'],
    ['a baseball game cut short', { sport: 'baseball', periods: periods(7) }, 'FINAL'],
    ['no line score', { periods: null }, 'FINAL'],
    ['a sport with no known regulation', { sport: 'volleyball', periods: periods(5) }, 'FINAL'],
    ['in progress', { status: 'in_progress' }, 'IN PROGRESS'],
    ['scheduled', { status: 'scheduled' }, 'SCHEDULED'],
    ['postponed', { status: 'postponed' }, 'POSTPONED'],
    ['canceled', { status: 'canceled' }, 'CANCELED'],
  ];
  for (const [name, over, label] of cases)
    it(name, () => expect(statusLabel(game(over))).toBe(label));
});

describe('formatWhen', () => {
  it('uses the requested zone and shortens it', () => {
    expect(formatWhen('2026-12-05T00:00:00.000Z', 'America/New_York')).toEqual({
      date: 'Fri, Dec 4',
      time: '7:00 PM ET',
    });
    expect(formatWhen('2026-07-05T00:30:00.000Z', 'America/Chicago').time).toBe('7:30 PM CT');
  });
});

describe('finalScoreFromGame', () => {
  const make = (g: Game, headline?: string | null) =>
    finalScoreFromGame({
      game: g,
      teams: caseTeams,
      records: [],
      headline,
      timezone: 'America/New_York',
    });

  it('puts away on the left and uses the data, not the page, for everything', () => {
    const data = make(game({ venue: 'E.A. Diddle Arena' }));
    expect(data.away.abbrev).toBe('LIB');
    expect(data.home.abbrev).toBe('WKU');
    expect(data.home.score).toBe(2);
    expect(data.detail).toBe('Fri, Dec 4 · E.A. Diddle Arena');
  });

  it('marks which side is the featured team, and neither when it is not playing', () => {
    const featured = (id: string | null, g: Partial<Game> = {}) =>
      finalScoreFromGame({
        game: game(g),
        teams: caseTeams,
        records: [],
        featuredTeamId: id,
        timezone: 'America/New_York',
      }).featured;
    expect(featured('wku')).toBe('home');
    expect(featured('wku', { homeTeamId: 'liberty', awayTeamId: 'wku' })).toBe('away');
    expect(featured('belmont')).toBeNull();
    expect(featured(null)).toBeNull();
  });

  it('leaves the record out when there is none, and the detail out when there is nothing to say', () => {
    expect(make(game({})).home.record).toBeNull();
  });

  it('gives a scheduled game its time and no score', () => {
    const data = make(game({ status: 'scheduled', score: null, periods: null }));
    expect(data.away.score).toBeNull();
    expect(data.detail).toContain('7:00 PM ET');
    expect(data.lineScore).toBeNull();
  });

  it('labels overtime and innings columns', () => {
    expect(make(game({ periods: periods(4) })).lineScore?.labels).toEqual(['1', '2', 'OT', '2OT']);
    expect(make(game({ sport: 'baseball', periods: periods(10) })).lineScore?.labels.at(-1)).toBe(
      '10',
    );
  });

  it('draws no line score for volleyball sets', () => {
    expect(make(game({ sport: 'volleyball', periods: periods(3) })).lineScore).toBeNull();
  });

  it('throws a clear error for a team that is not in the season data', () => {
    expect(() => make(game({ homeTeamId: 'nowhere' }))).toThrow(/nowhere/);
  });

  it('trims the headline, and turns a blank one into none', () => {
    expect(make(game({}), '  Week 6 ').headline).toBe('Week 6');
    expect(make(game({}), '  ').headline).toBeNull();
  });

  it('turns a season-data path into a URL with the asset function', () => {
    const data = finalScoreFromGame({
      game: game({}),
      teams: caseTeams,
      records: [],
      timezone: 'America/New_York',
      assetUrl: (p) => `https://x.test${p}`,
    });
    expect(data.home.logo).toBe('https://x.test/fixtures/logos/a.svg');
  });
});
