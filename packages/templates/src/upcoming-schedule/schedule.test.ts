// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Game, TeamRecord } from '@extra-point/schema';
import { game, prov, teams } from '../case-data.ts';
import { ScheduleData } from './data.ts';
import { upcomingSchedule } from './index.ts';
import { scheduleFromGames } from './from-schema.ts';

const OPPONENTS = ['liberty', 'mtsu', 'utep', 'latech', 'shsu', 'jsu', 'nmsu', 'ksu'];
const next = (i: number, over: Partial<Game> = {}): Game =>
  game({
    id: `s${String(i).padStart(2, '0')}`,
    homeTeamId: i % 2 === 0 ? 'wku' : (OPPONENTS[i] as string),
    awayTeamId: i % 2 === 0 ? (OPPONENTS[i] as string) : 'wku',
    date: `2026-12-${String(10 + i).padStart(2, '0')}T01:00:00.000Z`,
    status: 'scheduled',
    score: null,
    periods: [],
    broadcast: 'ESPN+',
    ...over,
  });
const record = (teamId: string, wins: number, losses: number): TeamRecord => ({
  teamId,
  sport: 'mbb',
  overall: { wins, losses, ties: null },
  conference: null,
  home: null,
  away: null,
  streak: null,
  prov,
});
const from = (games: Game[], extra: { count?: number; headline?: string | null } = {}) =>
  scheduleFromGames({
    teamId: 'wku',
    games,
    teams,
    records: [record('liberty', 10, 2)],
    sportLabel: "Men's basketball",
    timezone: 'America/Chicago',
    ...extra,
  });

describe('scheduleFromGames', () => {
  it('lists only upcoming games for the team, earliest first, with vs and at', () => {
    const data = ScheduleData.parse(
      from([
        next(3),
        next(0),
        next(1),
        game({ id: 'played', homeTeamId: 'wku', awayTeamId: 'utep' }),
        next(2, { homeTeamId: 'mtsu', awayTeamId: 'utep' }),
      ]),
    );
    expect(data.games.map((g) => g.opponent.name)).toEqual(
      [0, 1, 3].map((i) => teams[OPPONENTS[i] as string]!.school),
    );
    expect(data.games.map((g) => g.site)).toEqual(['home', 'away', 'away']);
  });

  it('prints the opponent record when the snapshot has it, and null when it does not', () => {
    const data = from([next(1), next(0)]);
    expect(data.games.find((g) => g.opponent.name === teams['liberty']!.school)?.record).toBe(
      '10-2',
    );
    expect(data.games.some((g) => g.record === null)).toBe(true);
  });

  it('says TBA when the time is not set, and carries the TV channel', () => {
    const data = from([next(0, { timeTbd: true, broadcast: null })]);
    expect(data.games[0]).toMatchObject({ time: 'TBA', tv: null });
    expect(from([next(0)]).games[0]?.time).toMatch(/\d+:\d\d [AP]M CT$/);
  });

  it('shows 5 games by default, and 1 to 6 when asked', () => {
    const games = Array.from({ length: 8 }, (_, i) => next(i));
    expect(from(games).games).toHaveLength(5);
    expect(from(games, { count: 2 }).games).toHaveLength(2);
    expect(from(games, { count: 99 }).games).toHaveLength(6);
    expect(from(games, { count: 0 }).games).toHaveLength(1);
  });

  it('trims the headline', () => {
    expect(from([next(0)], { headline: '  Next up  ' }).headline).toBe('Next up');
  });

  it('throws when the team is not in the season data', () => {
    expect(() =>
      scheduleFromGames({
        teamId: 'ghost',
        games: [],
        teams,
        records: [],
        sportLabel: null,
        timezone: 'America/Chicago',
      }),
    ).toThrow(/ghost/);
  });
});

describe('the upcoming schedule template', () => {
  const ctx = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const mount = (games: Game[]) => {
    const instance = upcomingSchedule.mount(ScheduleData.parse(from(games, { count: 6 })), ctx);
    document.body.append(instance.element);
    return instance;
  };
  const count = (el: HTMLElement, selector: string) => el.querySelectorAll(selector).length;

  it('draws a row for each game, and drops the TV column when no game has a channel', () => {
    const withTv = mount([next(0), next(1)]);
    expect(count(withTv.element, '.us-row')).toBe(2);
    expect(withTv.element.hasAttribute('data-notv')).toBe(false);
    expect(count(withTv.element, '.us-tv')).toBe(2);
    const noTv = mount([next(0, { broadcast: null }), next(1, { broadcast: null })]);
    expect(noTv.element.hasAttribute('data-notv')).toBe(true);
    expect(count(noTv.element, '.us-tv')).toBe(0);
  });

  it('marks a time that is not set, and tightens the rows for a long list', () => {
    const el = mount([next(0, { timeTbd: true }), next(1)]).element;
    expect(count(el, '.us-time[data-tba]')).toBe(1);
    expect(el.hasAttribute('data-many')).toBe(false);
    const many = mount(Array.from({ length: 6 }, (_, i) => next(i))).element;
    expect(many.hasAttribute('data-many')).toBe(true);
  });

  it('redraws in place when updated', () => {
    const instance = mount([next(0)]);
    instance.update(ScheduleData.parse(from(Array.from({ length: 4 }, (_, i) => next(i)))));
    expect(count(instance.element, '.us-row')).toBe(4);
  });
});
