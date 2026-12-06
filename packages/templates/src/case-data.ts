import type { Game, Team } from '@extra-point/schema';

// Edge-case fixtures for the screenshot and layout tests. Made-up scores and colors, with real
// school names where the point is the longest names in the conference. Each case is plain JSON
// of the shape the output page receives in a take message.

export interface TemplateCase {
  id: string;
  template: string;
  data: unknown;
}

export const NOW = '2026-12-05T15:00:00.000Z';
export const prov = { source: 'espn' as const, fetchedAt: NOW };

export function team(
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

export const teams: Record<string, Team> = Object.fromEntries(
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
    team('plain', 'Missouri State', 'MOST', null, null, null),
    team('blend', 'Panel Match', 'PM', '1f2328', '20252a', '/fixtures/logos/a.svg'),
    team('swap', 'Swap State', 'SWAP', '1d2227', 'ffcd00', '/fixtures/logos/b.svg'),
    team('lime', 'Light Color', 'LC', 'f4e04d', 'ffffff', '/fixtures/logos/a.svg'),
    team('broken', 'Broken Logo', 'BRK', 'a23b72', 'ffffff', '/fixtures/logos/does-not-exist.svg'),
    team('latech', 'Louisiana Tech', 'LT', '002f8b', 'e31837', '/fixtures/logos/b.svg'),
    team('shsu', 'Sam Houston', 'SHSU', 'f47321', 'ffffff', '/fixtures/logos/a.svg'),
    team('jsu', 'Jacksonville State', 'JSU', 'c8102e', 'ffffff', '/fixtures/logos/b.svg'),
    team('nmsu', 'New Mexico State', 'NMSU', '8c0b42', 'ffffff', '/fixtures/logos/a.svg'),
    team('ksu', 'Kennesaw State', 'KSU', 'fdbb30', '000000', '/fixtures/logos/b.svg'),
    team('utep', 'UTEP', 'UTEP', 'ff8200', '041e42', '/fixtures/logos/a.svg'),
    team('del', 'Delaware', 'DEL', '00539f', 'ffd200', '/fixtures/logos/b.svg'),
  ].map((t) => [t.id, t]),
);

export function game(over: Partial<Game> & Pick<Game, 'homeTeamId' | 'awayTeamId'>): Game {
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
