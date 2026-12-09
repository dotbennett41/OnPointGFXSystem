// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Game } from '@extra-point/schema';
import { game, teams } from '../case-data.ts';
import { AroundData } from './data.ts';
import { aroundFromGames } from './from-schema.ts';
import { aroundTheConference } from './index.ts';

const IDS = ['liberty', 'mtsu', 'utep', 'latech', 'shsu', 'jsu', 'nmsu', 'ksu', 'del', 'fiu'];
const pair = (i: number, over: Partial<Game> = {}): Game =>
  game({
    id: `g${String(i).padStart(2, '0')}`,
    awayTeamId: IDS[(i * 2) % IDS.length] as string,
    homeTeamId: IDS[(i * 2 + 1) % IDS.length] as string,
    date: `2026-12-05T${String(10 + i).padStart(2, '0')}:00:00.000Z`,
    ...over,
  });
const from = (games: Game[], headline: string | null = null) =>
  aroundFromGames({
    games,
    teams,
    homeTeamId: 'wku',
    title: 'Conference USA',
    sportLabel: "Men's basketball",
    headline,
    timezone: 'America/Chicago',
  });

describe('aroundFromGames', () => {
  it('prints scores, status and the winner of a final', () => {
    const data = AroundData.parse(
      from([
        game({
          id: 'a',
          awayTeamId: 'liberty',
          homeTeamId: 'mtsu',
          score: { home: 60, away: 70 },
          periods: [],
        }),
      ]),
    );
    const g = data.games[0]!;
    expect(g.status).toBe('FINAL');
    expect([g.away.score, g.home.score]).toEqual([70, 60]);
    expect([g.away.winner, g.home.winner]).toEqual([true, false]);
    expect(g.played).toBe(true);
    expect(g.highlight).toBe(false);
  });

  it('marks no winner for a game still on, and no score for one not played', () => {
    const live = from([pair(1, { status: 'in_progress', score: { home: 30, away: 28 } })]);
    expect(live.games[0]).toMatchObject({ status: 'IN PROGRESS', played: true });
    expect(live.games[0]?.home.winner).toBe(false);
    const later = from([pair(1, { status: 'scheduled', score: null, periods: [] })]);
    expect(later.games[0]?.played).toBe(false);
    expect(later.games[0]?.home.score).toBeNull();
    expect(later.games[0]?.status).toMatch(/ · \d+:\d\d [AP]M CT$/);
  });

  it('says TBA when the start time is not set', () => {
    const data = from([pair(1, { status: 'scheduled', score: null, timeTbd: true })]);
    expect(data.games[0]?.status).toMatch(/ · TBA$/);
  });

  it('highlights the home team game, in date order, and keeps it when trimming to 8', () => {
    const games = [
      ...Array.from({ length: 9 }, (_, i) => pair(i)),
      game({
        id: 'z',
        awayTeamId: 'wku',
        homeTeamId: 'liberty',
        date: '2026-12-06T20:00:00.000Z',
      }),
    ];
    const data = from(games);
    expect(data.games).toHaveLength(8);
    expect(data.games.at(-1)?.highlight).toBe(true);
    expect(data.games.filter((g) => g.highlight)).toHaveLength(1);
  });

  it('skips a game with a team the season data does not have', () => {
    expect(
      from([pair(1), game({ id: 'x', awayTeamId: 'ghost', homeTeamId: 'wku' })]).games,
    ).toHaveLength(1);
  });

  it('carries the title and the typed headline', () => {
    const data = from([pair(1)], '  Saturday  ');
    expect(data.title).toBe('Conference USA');
    expect(data.headline).toBe('Saturday');
  });
});

describe('the around the conference template', () => {
  const ctx = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const mount = (games: Game[]) => {
    const instance = aroundTheConference.mount(AroundData.parse(from(games)), ctx);
    document.body.append(instance.element);
    return instance;
  };
  const count = (el: HTMLElement, selector: string) => el.querySelectorAll(selector).length;

  it('draws up to 4 games in one row and more in two', () => {
    const one = mount(Array.from({ length: 4 }, (_, i) => pair(i)));
    expect(count(one.element, '.ac-card')).toBe(4);
    expect(one.element.hasAttribute('data-two')).toBe(false);
    expect(one.element.style.getPropertyValue('--n')).toBe('4');
    const two = mount(Array.from({ length: 5 }, (_, i) => pair(i)));
    expect(count(two.element, '.ac-card')).toBe(5);
    expect(two.element.hasAttribute('data-two')).toBe(true);
  });

  it('marks the winner and the home game, and leaves the score blank before the game', () => {
    const el = mount([
      pair(1),
      pair(2, { status: 'scheduled', score: null, periods: [] }),
      game({ id: 'w', awayTeamId: 'wku', homeTeamId: 'utep' }),
    ]).element;
    expect(count(el, '.ac-half[data-winner]')).toBe(2);
    // Each half that won carries the winner bar; the half that lost is the quieter one.
    expect(count(el, '.ac-half[data-loser]')).toBe(2);
    expect(count(el, '.ac-card[data-home]')).toBe(1);
    const scores = [...el.querySelectorAll('.ac-score')].map((s) => s.textContent);
    expect(scores.filter((s) => s === '')).toHaveLength(2);
  });

  it('redraws in place when updated', () => {
    const instance = mount([pair(1)]);
    instance.update(AroundData.parse(from(Array.from({ length: 6 }, (_, i) => pair(i)))));
    expect(count(instance.element, '.ac-card')).toBe(6);
    expect(instance.element.hasAttribute('data-two')).toBe(true);
  });

  it('puts the headline in the big title and the conference in the line under it', () => {
    const title = (el: HTMLElement) => el.querySelector('[data-slot="title"]')!.textContent;
    const sub = (el: HTMLElement) => el.querySelector('[data-slot="subtitle"]')!.textContent;
    const plain = mount([pair(1)]).element;
    expect(plain.hasAttribute('data-headline')).toBe(false);
    expect(title(plain)).toBe('Conference USA');
    const withHeadline = aroundTheConference.mount(
      AroundData.parse(from([pair(1)], 'Saturday')),
      ctx,
    ).element;
    expect(withHeadline.hasAttribute('data-headline')).toBe(true);
    expect(title(withHeadline)).toBe('Saturday');
    expect(sub(withHeadline)).toContain('Conference USA');
  });
});
