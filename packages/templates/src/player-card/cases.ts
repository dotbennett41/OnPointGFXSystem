import type { Player, StatLine } from '@extra-point/schema';
import footballConfig from '../../../../config/stats/football.json' with { type: 'json' };
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import { game, prov, teams, type TemplateCase } from '../case-data.ts';
import type { CardStatsConfig } from '../shared/stats.ts';
import { playerCardFromParts } from './from-schema.ts';

// Edge cases for template 9. Made-up players and stat lines, with the real stat config.

const mbb = mbbConfig as unknown as CardStatsConfig;
const football = footballConfig as unknown as CardStatsConfig;

export const player = (over: Partial<Player> = {}): Player => ({
  id: 'wku-mbb-0012',
  teamId: 'wku',
  sport: 'mbb',
  season: '2026-27',
  firstName: 'Jordan',
  lastName: 'Ellis',
  displayName: 'Jordan Ellis',
  jersey: '12',
  position: 'G',
  classYear: 'Sr',
  hometown: null,
  height: null,
  headshot: { cutout: '/fixtures/headshots/sample.svg', original: null, source: 'espn' },
  prov,
  ...over,
});
export const line = (p: Player, scope: 'season' | 'game', stats: StatLine['stats']): StatLine => ({
  subject: { kind: 'player', id: p.id },
  sport: p.sport,
  scope,
  gameId: scope === 'game' ? 'g' : null,
  stats,
  prov,
});

export const seasonOf = (p: Player, stats: StatLine['stats']) => ({
  scope: 'season' as const,
  line: line(p, 'season', stats),
});
export const gameLine = (
  p: Player,
  stats: StatLine['stats'] | null,
  opponentId: string,
  home = true,
) => ({
  scope: 'game' as const,
  line: stats ? line(p, 'game', stats) : null,
  game: {
    game: game({
      homeTeamId: home ? p.teamId : opponentId,
      awayTeamId: home ? opponentId : p.teamId,
      score: home ? { home: 78, away: 71 } : { home: 71, away: 66 },
    }),
    opponent: teams[opponentId]!,
  },
});

const make = (
  id: string,
  p: Player,
  rest: Omit<Parameters<typeof playerCardFromParts>[0], 'player' | 'team' | 'timezone'> & {
    teamId?: string;
  },
): TemplateCase => ({
  id,
  template: 'player-card',
  data: playerCardFromParts({
    player: p,
    team: teams[rest.teamId ?? p.teamId]!,
    timezone: 'America/Chicago',
    ...rest,
  }),
});

const seasonStats = {
  ppg: 18.4,
  rpg: 6.2,
  apg: 4.1,
  fgPct: 47.3,
  tpPct: 38.5,
  spg: 1.6,
  bpg: 0.4,
  topg: 2.1,
};
const gameStats = { pts: 24, reb: 7, ast: 5, fg: '9-16', tp: '3-6', stl: 2, blk: 0, tov: 3 };

const qb = player({
  id: 'wku-football-0007',
  sport: 'football',
  season: '2026',
  firstName: 'Cam',
  lastName: 'Whitfield',
  displayName: 'Cam Whitfield',
  jersey: '7',
  position: 'QB',
  classYear: 'Jr',
});

export const playerCardCases: TemplateCase[] = [
  make('basketball-season', player(), { config: mbb, ...seasonOf(player(), seasonStats) }),
  make('basketball-last-game-win', player(), {
    config: mbb,
    ...gameLine(player(), gameStats, 'liberty'),
  }),
  make('basketball-game-road-loss', player(), {
    config: mbb,
    ...gameLine(player(), gameStats, 'mtsu', false),
  }),
  make('football-qb-six-stats', qb, {
    config: football,
    count: 6,
    ...seasonOf(qb, {
      passYds: 2841,
      passTd: 21,
      passInt: 6,
      passPct: 64.2,
      qbRating: 148.3,
      rushYds: 212,
      rushTd: 4,
    }),
  }),
  make(
    'football-kicker-game',
    player({
      id: 'wku-football-0036',
      sport: 'football',
      season: '2026',
      displayName: 'Mateo Cruz',
      firstName: 'Mateo',
      lastName: 'Cruz',
      jersey: '36',
      position: 'PK',
      classYear: 'So',
    }),
    {
      config: football,
      ...gameLine(
        player({ id: 'wku-football-0036', sport: 'football', position: 'PK' }),
        { fgMadeAtt: '3-4', fgLong: 47, xpMadeAtt: '2-2', kickPts: 11 },
        'latech',
      ),
    },
  ),
  make('some-stats-missing', player(), {
    config: mbb,
    ...seasonOf(player(), { ppg: 9.1, rpg: 3.3, apg: null, fgPct: 41, tpPct: null, spg: 0.8 }),
  }),
  make('three-stats', player(), { config: mbb, count: 3, ...seasonOf(player(), seasonStats) }),
  make(
    'opponent-no-headshot',
    player({
      id: 'liberty-mbb-0003',
      teamId: 'liberty',
      displayName: 'Terrence Boyd',
      firstName: 'Terrence',
      lastName: 'Boyd',
      jersey: '3',
      headshot: { cutout: null, original: null, source: null },
    }),
    {
      config: mbb,
      ...gameLine(player({ id: 'liberty-mbb-0003', teamId: 'liberty' }), gameStats, 'wku', false),
    },
  ),
  make(
    'no-headshot-no-number',
    player({
      headshot: { cutout: null, original: null, source: null },
      jersey: null,
      position: null,
      classYear: null,
    }),
    { config: mbb, ...seasonOf(player(), seasonStats) },
  ),
  make(
    'broken-headshot',
    player({
      headshot: { cutout: '/fixtures/headshots/missing.svg', original: null, source: 'espn' },
    }),
    {
      config: mbb,
      ...seasonOf(player(), seasonStats),
    },
  ),
  make('sat-out-the-game', player(), { config: mbb, ...gameLine(player(), null, 'liberty') }),
  make('no-season-line', player(), { config: mbb, scope: 'season', line: null }),
  make(
    'position-with-no-stats',
    player({
      id: 'wku-football-0072',
      sport: 'football',
      season: '2026',
      displayName: 'Dre Walker',
      jersey: '72',
      position: 'OL',
      classYear: 'Sr',
    }),
    { config: football, scope: 'season', line: null },
  ),
  make('sport-without-stats', player({ sport: 'volleyball', position: 'OH', jersey: '5' }), {
    config: null,
    scope: 'season',
    line: null,
  }),
  make(
    'longest-name-and-school',
    player({
      id: 'fiu-mbb-0001',
      teamId: 'fiu',
      displayName: 'Bartholomew Featherstone',
      firstName: 'Bartholomew',
      lastName: 'Featherstone',
      jersey: '00',
    }),
    { config: mbb, ...seasonOf(player({ id: 'fiu-mbb-0001' }), seasonStats) },
  ),
  make(
    'no-logo-no-colors',
    player({
      id: 'plain-mbb-0001',
      teamId: 'plain',
      headshot: { cutout: null, original: null, source: null },
    }),
    { config: mbb, ...seasonOf(player({ id: 'plain-mbb-0001' }), seasonStats) },
  ),
];
