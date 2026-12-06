import type { Player } from '@extra-point/schema';
import footballConfig from '../../../../config/stats/football.json' with { type: 'json' };
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import { teams, type TemplateCase } from '../case-data.ts';
import { gameLine, player, seasonOf } from '../player-card/cases.ts';
import type { CardStatsConfig } from '../shared/stats.ts';
import { headToHeadFromParts } from './from-schema.ts';

// Edge cases for template 12. Made-up players and stat lines, with the real stat config.

const mbb = mbbConfig as unknown as CardStatsConfig;
const football = footballConfig as unknown as CardStatsConfig;

const ellis = player();
const boyd = player({
  id: 'liberty-mbb-0003',
  teamId: 'liberty',
  displayName: 'Terrence Boyd',
  firstName: 'Terrence',
  lastName: 'Boyd',
  jersey: '3',
  position: 'G',
  classYear: 'Jr',
});
const noPhoto = { headshot: { cutout: null, original: null, source: null } };

const ellisSeason = {
  ppg: 18.4,
  rpg: 6.2,
  apg: 4.1,
  fgPct: 47.3,
  tpPct: 38.5,
  spg: 1.6,
  bpg: 0.4,
  topg: 2.1,
};
const boydSeason = {
  ppg: 15.9,
  rpg: 7.5,
  apg: 4.1,
  fgPct: 44.1,
  tpPct: 40.2,
  spg: 1.1,
  bpg: 0.9,
  topg: 3.4,
};

const football1 = (id: string, name: string, position: string, teamId = 'wku'): Player =>
  player({
    id,
    teamId,
    sport: 'football',
    season: '2026',
    displayName: name,
    firstName: name.split(' ')[0]!,
    lastName: name.split(' ').slice(1).join(' '),
    position,
    jersey: String(id.length),
  });
const qb1 = football1('wku-football-0007', 'Cam Whitfield', 'QB');
const qb2 = football1('liberty-football-0011', 'Marcus Doyle', 'QB', 'liberty');
const rb = football1('wku-football-0028', 'Eli Brooks', 'RB');
const qbSeason = {
  passYds: 2841,
  passTd: 21,
  passInt: 6,
  passPct: 64.2,
  qbRating: 148.3,
  rushYds: 212,
  rushTd: 4,
};

const make = (
  id: string,
  left: Parameters<typeof headToHeadFromParts>[0]['left'],
  right: Parameters<typeof headToHeadFromParts>[0]['right'],
  config: CardStatsConfig,
  count?: number,
): TemplateCase => ({
  id,
  template: 'head-to-head',
  data: headToHeadFromParts({
    left,
    right,
    config,
    count,
    sportLabel: config === mbb ? "Men's basketball" : 'Football',
    timezone: 'America/Chicago',
  }),
});
const pick = (p: Player, stats: Record<string, number | string | null>) => ({
  player: p,
  team: teams[p.teamId]!,
  ...seasonOf(p, stats),
});
const pickGame = (
  p: Player,
  stats: Record<string, number | string | null>,
  opponent: string,
  home = true,
) => ({
  player: p,
  team: teams[p.teamId]!,
  ...gameLine(p, stats, opponent, home),
});

const gameA = { pts: 24, reb: 7, ast: 5, fg: '9-16', tp: '3-6', stl: 2, blk: 0, tov: 3 };
const gameB = { pts: 17, reb: 11, ast: 5, fg: '6-14', tp: '1-5', stl: 1, blk: 2, tov: 1 };

export const headToHeadCases: TemplateCase[] = [
  make('basketball-season', pick(ellis, ellisSeason), pick(boyd, boydSeason), mbb),
  make(
    'basketball-last-game',
    pickGame(ellis, gameA, 'liberty'),
    pickGame(boyd, gameB, 'wku', false),
    mbb,
  ),
  make('four-rows', pick(ellis, ellisSeason), pick(boyd, boydSeason), mbb, 4),
  make('one-row', pick(ellis, ellisSeason), pick(boyd, boydSeason), mbb, 1),
  make(
    'ties-lit-on-neither',
    pick(ellis, ellisSeason),
    pick(player({ id: 'x', teamId: 'mtsu' }), ellisSeason),
    mbb,
  ),
  make(
    'quarterbacks',
    pick(qb1, qbSeason),
    pick(qb2, { ...qbSeason, passYds: 3120, passInt: 11, rushYds: 90, rushTd: 1 }),
    football,
  ),
  make(
    'quarterback-and-running-back-share-two',
    pick(qb1, qbSeason),
    pick(rb, { rushAtt: 140, rushYds: 702, rushYpc: 5, rushTd: 7, rec: 18, recYds: 160 }),
    football,
  ),
  make(
    'game-stats-with-text-values',
    pickGame(ellis, gameA, 'liberty'),
    pickGame(boyd, { ...gameB, pts: 24 }, 'wku', false),
    mbb,
  ),
  make(
    'no-headshots',
    pick(player(noPhoto), ellisSeason),
    pick(player({ ...boyd, ...noPhoto }), boydSeason),
    mbb,
  ),
  make(
    'longest-names',
    pick(
      player({
        id: 'fiu-mbb-0001',
        teamId: 'fiu',
        displayName: 'Bartholomew Featherstone',
        jersey: '00',
      }),
      ellisSeason,
    ),
    pick(
      player({
        id: 'mtsu-mbb-0001',
        teamId: 'mtsu',
        displayName: 'Maximilian Wolfeschlegel-Hargrove',
        jersey: '99',
      }),
      boydSeason,
    ),
    mbb,
  ),
  make(
    'teammates',
    pick(ellis, ellisSeason),
    pick(
      player({ id: 'wku-mbb-0003', displayName: 'Devin Park', jersey: '3', position: 'F' }),
      boydSeason,
    ),
    mbb,
  ),
  make(
    'broken-headshot-and-no-colors',
    pick(
      player({
        headshot: { cutout: '/fixtures/headshots/missing.svg', original: null, source: 'espn' },
      }),
      ellisSeason,
    ),
    pick(
      player({ id: 'plain-mbb-0001', teamId: 'plain', displayName: 'Sam Rowe', ...noPhoto }),
      boydSeason,
    ),
    mbb,
  ),
];
