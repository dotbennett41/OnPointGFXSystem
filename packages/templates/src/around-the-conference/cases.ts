import type { Game } from '@extra-point/schema';
import { game, type TemplateCase } from '../case-data.ts';
import { teams } from '../case-data.ts';
import { aroundFromGames } from './from-schema.ts';

// Edge cases for template 5. Made-up scores, real school names.

let counter = 0;
const g = (
  home: string,
  away: string,
  homePoints: number | null,
  awayPoints: number | null,
  over: Partial<Game> = {},
): Game =>
  game({
    id: `around-${(counter += 1)}`,
    homeTeamId: home,
    awayTeamId: away,
    score:
      homePoints === null || awayPoints === null ? null : { home: homePoints, away: awayPoints },
    periods: null,
    date: `2026-12-0${5 + (counter % 2)}T${String(18 + (counter % 4)).padStart(2, '0')}:00:00.000Z`,
    ...over,
  });

const build = (games: Game[], headline: string | null = null, sportLabel = "Men's basketball") =>
  aroundFromGames({
    games,
    teams,
    homeTeamId: 'wku',
    title: 'Conference USA',
    sportLabel,
    headline,
    timezone: 'America/Chicago',
  });

const EIGHT = (): Game[] => [
  g('wku', 'liberty', 78, 71),
  g('mtsu', 'latech', 64, 70),
  g('shsu', 'jsu', 81, 79, {
    periods: [
      { home: 30, away: 30 },
      { home: 40, away: 40 },
      { home: 11, away: 9 },
    ],
  }),
  g('utep', 'ksu', 55, 52),
  g('nmsu', 'del', 90, 62),
  g('fiu', 'gw', 101, 98),
  g('plain', 'blend', 60, 75),
  g('swap', 'lime', 70, 68),
];

export const aroundCases: TemplateCase[] = [
  {
    id: 'eight-games',
    template: 'around-the-conference',
    data: build(EIGHT()),
  },
  {
    id: 'eight-games-headline',
    template: 'around-the-conference',
    data: build(
      EIGHT(),
      "Around Conference USA: Saturday's results and what they mean for the tournament race",
    ),
  },
  {
    id: 'four-games',
    template: 'around-the-conference',
    data: build(EIGHT().slice(0, 4)),
  },
  {
    id: 'one-game',
    template: 'around-the-conference',
    data: build(EIGHT().slice(0, 1), 'Week 6 results'),
  },
  {
    id: 'unplayed-and-postponed',
    template: 'around-the-conference',
    data: build([
      g('wku', 'liberty', 78, 71),
      g('mtsu', 'latech', null, null, { status: 'scheduled', date: '2026-12-12T01:00:00.000Z' }),
      g('shsu', 'jsu', null, null, {
        status: 'scheduled',
        date: '2026-12-12T02:00:00.000Z',
        timeTbd: true,
      }),
      g('utep', 'ksu', null, null, { status: 'postponed' }),
      g('nmsu', 'del', null, null, { status: 'canceled' }),
      g('fiu', 'gw', 41, 38, { status: 'in_progress' }),
    ]),
  },
  {
    id: 'home-team-not-playing',
    template: 'around-the-conference',
    data: build(EIGHT().slice(1, 7)),
  },
  {
    id: 'no-logos-no-colors',
    template: 'around-the-conference',
    data: build([
      g('plain', 'broken', 66, 61),
      g('blend', 'wku', 80, 79),
      g('lime', 'swap', 70, 60),
    ]),
  },
  {
    id: 'longest-names',
    template: 'around-the-conference',
    data: build([
      g('fiu', 'gw', 101, 98),
      g('mtsu', 'nmsu', 64, 70),
      g('latech', 'shsu', 81, 79),
      g('jsu', 'ksu', 55, 52),
      g('wku', 'fiu', 90, 62),
    ]),
  },
  {
    id: 'women-basketball-title',
    template: 'around-the-conference',
    data: build(EIGHT().slice(0, 5), null, "Women's basketball"),
  },
];
