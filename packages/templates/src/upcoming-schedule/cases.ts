import type { Game, TeamRecord } from '@extra-point/schema';
import { game, prov, teams, type TemplateCase } from '../case-data.ts';
import { scheduleFromGames } from './from-schema.ts';

// Edge cases for template 6. Made-up dates and records.

let counter = 0;
const next = (opponent: string, home: boolean, over: Partial<Game> = {}): Game => {
  counter += 1;
  return game({
    id: `schedule-${counter}`,
    homeTeamId: home ? 'wku' : opponent,
    awayTeamId: home ? opponent : 'wku',
    status: 'scheduled',
    score: null,
    periods: null,
    date: `2026-12-${String(10 + ((counter * 2) % 18)).padStart(2, '0')}T01:00:00.000Z`,
    broadcast: 'ESPN+',
    ...over,
  });
};

const records: TeamRecord[] = ['liberty', 'mtsu', 'latech', 'fiu', 'gw', 'jsu'].map(
  (teamId, i) => ({
    teamId,
    sport: 'mbb',
    overall: { wins: 10 - i, losses: i + 2, ties: null },
    conference: null,
    home: null,
    away: null,
    streak: null,
    prov,
  }),
);

const build = (games: Game[], count?: number, headline: string | null = null, teamId = 'wku') =>
  scheduleFromGames({
    teamId,
    games,
    teams,
    records,
    sportLabel: "Men's basketball",
    count,
    headline,
    timezone: 'America/Chicago',
  });

const SIX = (): Game[] => [
  next('liberty', true),
  next('mtsu', false),
  next('latech', true),
  next('fiu', false),
  next('gw', true),
  next('jsu', false),
];

export const scheduleCases: TemplateCase[] = [
  { id: 'six-games', template: 'upcoming-schedule', data: build(SIX(), 6) },
  {
    id: 'six-games-headline',
    template: 'upcoming-schedule',
    data: build(
      SIX(),
      6,
      "What's next for the Hilltoppers on the road to the conference tournament",
    ),
  },
  { id: 'three-games', template: 'upcoming-schedule', data: build(SIX(), 3) },
  {
    id: 'time-not-set-no-tv',
    template: 'upcoming-schedule',
    data: build(
      [
        next('liberty', true, { timeTbd: true, broadcast: null }),
        next('mtsu', false, { broadcast: null }),
        next('latech', true, { timeTbd: true, broadcast: null }),
      ],
      3,
    ),
  },
  {
    id: 'some-tv',
    template: 'upcoming-schedule',
    data: build(
      [
        next('liberty', true, { broadcast: 'CBS Sports Network' }),
        next('mtsu', false, { broadcast: null }),
        next('latech', true),
      ],
      3,
    ),
  },
  {
    id: 'longest-names',
    template: 'upcoming-schedule',
    data: build([next('fiu', true), next('gw', false), next('nmsu', true), next('mtsu', false)], 4),
  },
  {
    id: 'no-logos-no-colors',
    template: 'upcoming-schedule',
    data: build([next('plain', true), next('broken', false), next('blend', true)], 3),
  },
  {
    id: 'one-game-left',
    template: 'upcoming-schedule',
    data: build([next('liberty', false)], 5),
  },
];
