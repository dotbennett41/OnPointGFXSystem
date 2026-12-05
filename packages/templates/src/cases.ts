import type { Game, Team, TeamRecord } from '@extra-point/schema';
import { finalScoreFromGame } from './final-score/from-schema.ts';

// Edge-case fixtures for the screenshot and layout tests. Made-up scores and colors, with real
// school names where the point is the longest names in the conference. Each case is plain JSON
// of the shape the output page receives in a take message.

export interface TemplateCase {
  id: string;
  template: string;
  data: unknown;
}

const NOW = '2026-12-05T15:00:00.000Z';
const prov = { source: 'espn' as const, fetchedAt: NOW };

function team(
  id: string,
  school: string,
  abbrev: string,
  primary: string | null,
  secondary: string | null,
  logo: string | null = '/fixtures/logos/a.svg',
  shortName: string = school,
): Team {
  return {
    id,
    school,
    shortName,
    abbrev,
    mascot: null,
    conference: 'Conference USA',
    colors: { primary, secondary },
    logos: { primary: logo, onDark: null, onLight: null },
    sourceIds: {},
    prov,
  };
}

const teams: Record<string, Team> = Object.fromEntries(
  [
    team('wku', 'Western Kentucky', 'WKU', 'c8102e', 'ffffff'),
    team('liberty', 'Liberty', 'LIB', '12294d', 'c8102e', '/fixtures/logos/b.svg'),
    team(
      'mtsu',
      'Middle Tennessee',
      'MTSU',
      '0066cc',
      'ffffff',
      '/fixtures/logos/b.svg',
      'Middle Tenn',
    ),
    team('gw', 'George Washington', 'GW', '1f3a5f', 'b8a370', '/fixtures/logos/a.svg', 'GW'),
    team(
      'fiu',
      'Florida International',
      'FIU',
      '081e3f',
      'b6862c',
      '/fixtures/logos/wide.svg',
      'FIU',
    ),
    team('redrock', 'Red Rock', 'RR', 'c41230', 'ffffff', '/fixtures/logos/b.svg'),
    team('plain', 'Missouri State', 'MOST', null, null, null),
    team('blend', 'Panel Match', 'PM', '1f2328', '20252a', '/fixtures/logos/a.svg'),
    team('swap', 'Swap State', 'SWAP', '1d2227', 'ffcd00', '/fixtures/logos/b.svg'),
    team('lime', 'Light Color', 'LC', 'f4e04d', 'ffffff', '/fixtures/logos/a.svg'),
    team('broken', 'Broken Logo', 'BRK', 'a23b72', 'ffffff', '/fixtures/logos/does-not-exist.svg'),
  ].map((t) => [t.id, t]),
);

const record = (teamId: string, sport: Game['sport'], w: number, l: number): TeamRecord => ({
  teamId,
  sport,
  overall: { wins: w, losses: l, ties: null },
  conference: null,
  home: null,
  away: null,
  streak: null,
  prov,
});
const records: TeamRecord[] = [
  record('wku', 'mbb', 6, 3),
  record('liberty', 'mbb', 8, 1),
  record('mtsu', 'mbb', 5, 5),
  record('gw', 'mbb', 12, 10),
  record('fiu', 'mbb', 3, 17),
  record('blend', 'mbb', 4, 5),
  record('swap', 'mbb', 4, 6),
  record('lime', 'mbb', 2, 8),
  record('broken', 'mbb', 1, 9),
  record('wku', 'baseball', 31, 22),
  record('liberty', 'baseball', 40, 15),
  record('wku', 'wsoccer', 9, 4),
  record('liberty', 'wsoccer', 8, 5),
];

function game(over: Partial<Game> & Pick<Game, 'homeTeamId' | 'awayTeamId'>): Game {
  return {
    id: 'g',
    sport: 'mbb',
    date: '2026-12-05T00:00:00.000Z',
    status: 'final',
    score: { home: 78, away: 71 },
    periods: [
      { home: 40, away: 33 },
      { home: 38, away: 38 },
    ],
    venue: 'E.A. Diddle Arena',
    broadcast: null,
    conferenceGame: true,
    prov,
    ...over,
  };
}

const score = (g: Game, headline: string | null = null, featuredTeamId: string | null = null) =>
  finalScoreFromGame({
    game: g,
    teams,
    records,
    headline,
    featuredTeamId,
    timezone: 'America/New_York',
  });

const innings = (runsHome: number[], runsAway: number[]) =>
  runsHome.map((h, i) => ({ home: h, away: runsAway[i] ?? 0 }));

const LONG_HEADLINE =
  "Around Conference USA: Saturday's results and what they mean for the tournament race";

export const finalScoreCases: TemplateCase[] = [
  {
    id: 'full',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'liberty' })),
  },
  {
    id: 'headline',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'liberty' }), 'Week 6 results'),
  },
  {
    id: 'headline-two-lines',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'liberty' }), LONG_HEADLINE),
  },
  {
    id: 'overtime-three-digits',
    template: 'final-score',
    data: score(
      game({
        homeTeamId: 'wku',
        awayTeamId: 'mtsu',
        score: { home: 101, away: 98 },
        periods: [
          { home: 44, away: 41 },
          { home: 45, away: 48 },
          { home: 12, away: 9 },
        ],
      }),
    ),
  },
  {
    id: 'long-names',
    template: 'final-score',
    data: score(game({ homeTeamId: 'fiu', awayTeamId: 'gw', score: { home: 64, away: 82 } })),
  },
  {
    id: 'no-logo-no-record',
    template: 'final-score',
    data: score(game({ homeTeamId: 'plain', awayTeamId: 'broken', sport: 'wbb' })),
  },
  {
    id: 'broken-logo',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'broken' })),
  },
  {
    id: 'colors-match-panel',
    template: 'final-score',
    data: score(game({ homeTeamId: 'blend', awayTeamId: 'swap' })),
  },
  {
    // Both red. WKU is featured, so the visitor changes to white.
    id: 'same-color-featured-home',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'redrock' }), null, 'wku'),
  },
  {
    // The same two teams with WKU on the road. WKU still keeps its red.
    id: 'same-color-featured-away',
    template: 'final-score',
    data: score(game({ homeTeamId: 'redrock', awayTeamId: 'wku' }), null, 'wku'),
  },
  {
    id: 'light-team-color',
    template: 'final-score',
    data: score(game({ homeTeamId: 'wku', awayTeamId: 'lime' })),
  },
  {
    id: 'scoreless-draw',
    template: 'final-score',
    data: score(
      game({
        sport: 'wsoccer',
        homeTeamId: 'wku',
        awayTeamId: 'liberty',
        score: { home: 0, away: 0 },
        periods: [
          { home: 0, away: 0 },
          { home: 0, away: 0 },
        ],
        venue: null,
      }),
    ),
  },
  {
    id: 'extra-innings-with-headline',
    template: 'final-score',
    data: score(
      game({
        sport: 'baseball',
        homeTeamId: 'wku',
        awayTeamId: 'liberty',
        score: { home: 7, away: 6 },
        periods: innings(
          [0, 1, 0, 2, 0, 0, 3, 0, 0, 0, 0, 1],
          [1, 0, 0, 0, 2, 0, 0, 3, 0, 0, 0, 0],
        ),
      }),
      LONG_HEADLINE,
    ),
  },
  {
    id: 'in-progress',
    template: 'final-score',
    data: score(
      game({
        homeTeamId: 'wku',
        awayTeamId: 'liberty',
        status: 'in_progress',
        score: { home: 41, away: 38 },
        periods: null,
      }),
    ),
  },
  {
    id: 'scheduled',
    template: 'final-score',
    data: score(
      game({
        homeTeamId: 'wku',
        awayTeamId: 'liberty',
        status: 'scheduled',
        score: null,
        periods: null,
        date: '2026-12-13T00:00:00.000Z',
      }),
    ),
  },
  {
    id: 'postponed',
    template: 'final-score',
    data: score(
      game({
        homeTeamId: 'wku',
        awayTeamId: 'mtsu',
        status: 'postponed',
        score: null,
        periods: null,
      }),
    ),
  },
  {
    id: 'canceled-with-headline',
    template: 'final-score',
    data: score(
      game({
        homeTeamId: 'wku',
        awayTeamId: 'mtsu',
        status: 'canceled',
        score: null,
        periods: null,
      }),
      'Week 6 results',
    ),
  },
];

export const lowerThirdCases: TemplateCase[] = [
  {
    id: 'name-and-title',
    template: 'lower-third-name',
    data: { name: 'Sam Rivera', title: 'Play-by-play' },
  },
  { id: 'name-only', template: 'lower-third-name', data: { name: 'Jordan Ellis', title: null } },
  {
    id: 'twenty-four-characters',
    template: 'lower-third-name',
    data: { name: 'Bartholomew Featherstone', title: 'Sideline reporter' },
  },
  {
    id: 'very-long-name-and-title',
    template: 'lower-third-name',
    data: {
      name: 'Bartholomew Featherstone-Hargrove III',
      title: 'Associate head coach and director of player development',
    },
  },
  {
    id: 'accents',
    template: 'lower-third-name',
    data: { name: 'José Núñez-Peña', title: 'Análisis' },
  },
  {
    id: 'one-unbreakable-word',
    template: 'lower-third-name',
    data: { name: 'Wolfeschlegelsteinhausenbergerdorff', title: null },
  },
];

export const allCases: TemplateCase[] = [...finalScoreCases, ...lowerThirdCases];
export const caseTeams = teams;
