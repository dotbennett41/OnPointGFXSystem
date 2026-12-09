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

  it('draws a card for each game, with the channel under the name only when there is one', () => {
    const withTv = mount([next(0), next(1)]);
    expect(count(withTv.element, '.us-card')).toBe(2);
    expect(count(withTv.element, '.us-tv')).toBe(2);
    expect(withTv.element.dataset['n']).toBe('2');
    const noTv = mount([next(0, { broadcast: null }), next(1, { broadcast: null })]);
    expect(count(noTv.element, '.us-tv')).toBe(0);
  });

  it('splits the date into a weekday and a month and day, and marks a time that is not set', () => {
    const el = mount([next(0, { timeTbd: true }), next(1)]).element;
    expect(count(el, '.us-time[data-tba]')).toBe(1);
    expect(el.querySelector('.us-dow')?.textContent).toMatch(/^[A-Z][a-z]{2}$/);
    expect(el.querySelector('.us-md')?.textContent).toMatch(/^[A-Z][a-z]{2} \d+$/);
    expect(el.querySelector('.us-site')?.textContent).toMatch(/^(vs|at)$/);
  });

  it('puts the headline in the big title and the team in the line under it', () => {
    const plain = mount([next(0), next(1)]);
    const title = plain.element.querySelector<HTMLElement>('[data-slot="title"]')!;
    const sub = plain.element.querySelector<HTMLElement>('[data-slot="subtitle"]')!;
    expect(plain.element.hasAttribute('data-headline')).toBe(false);
    expect(sub.textContent).toBe('Next 2 games');
    expect(title.getAttribute('data-xp-slot')).toBe('team');
    plain.update(ScheduleData.parse(from([next(0), next(1)], { headline: 'Big week' })));
    expect(title.textContent).toBe('Big week');
    expect(sub.textContent).toContain('Next 2 games');
    // With a headline, the team is picked from the line under it.
    expect(title.hasAttribute('data-xp-slot')).toBe(false);
    expect(sub.getAttribute('data-xp-slot')).toBe('team');
  });

  it('redraws in place when updated', () => {
    const instance = mount([next(0)]);
    instance.update(ScheduleData.parse(from(Array.from({ length: 4 }, (_, i) => next(i)))));
    expect(count(instance.element, '.us-card')).toBe(4);
  });
});
