import type { Game, TeamRecord } from '@extra-point/schema';
import { game, prov, teams, type TemplateCase } from '../case-data.ts';
import { player } from '../player-card/cases.ts';
import { matchupFromParts, type MatchupSideParts, type TeamLeader } from './from-schema.ts';

// Edge cases for template 8. Made-up records and leaders.

const wl = (wins: number, losses: number) => ({ wins, losses, ties: null });
const record = (
  teamId: string,
  overall: [number, number],
  more: Partial<Pick<TeamRecord, 'conference' | 'home' | 'away' | 'streak'>> = {},
): TeamRecord => ({
  teamId,
  sport: 'mbb',
  overall: wl(...overall),
  conference: null,
  home: null,
  away: null,
  streak: null,
  prov,
  ...more,
});
const fullRecord = (teamId: string, overall: [number, number], streak: string | null = 'W3') =>
  record(teamId, overall, {
    conference: wl(Math.floor(overall[0] / 2), Math.floor(overall[1] / 2)),
    home: wl(Math.floor(overall[0] / 2) + 1, 1),
    away: wl(Math.floor(overall[0] / 3), 2),
    streak,
  });
const leader = (teamId: string, name: string, stat: string, value: string): TeamLeader => ({
  player: player({ id: `${teamId}-l`, teamId, displayName: name }),
  stat,
  value,
});
const side = (
  teamId: string,
  rec: TeamRecord | null,
  lead: TeamLeader | null = null,
): MatchupSideParts => ({ team: teams[teamId]!, record: rec, leader: lead });

const future = (over: Partial<Game> & Pick<Game, 'homeTeamId' | 'awayTeamId'>): Game =>
  game({
    id: 'next',
    status: 'scheduled',
    score: null,
    periods: null,
    date: '2026-12-12T01:00:00.000Z',
    venue: 'E.A. Diddle Arena',
    broadcast: 'ESPN+',
    ...over,
  });
const make = (
  id: string,
  g: Game,
  away: MatchupSideParts,
  home: MatchupSideParts,
  headline: string | null = null,
  sport: 'mbb' | 'football' = 'mbb',
): TemplateCase => ({
  id,
  template: 'matchup-preview',
  data: matchupFromParts({
    game: g,
    away,
    home,
    sportLabel: sport === 'mbb' ? "Men's basketball" : 'Football',
    headline,
    timezone: 'America/Chicago',
  }),
});

const lib = () =>
  side(
    'liberty',
    fullRecord('liberty', [10, 2]),
    leader('liberty', 'Terrence Boyd', 'PPG', '21.4'),
  );
const wku = () =>
  side('wku', fullRecord('wku', [8, 4], 'L1'), leader('wku', 'Jordan Ellis', 'PPG', '18.4'));

export const matchupCases: TemplateCase[] = [
  make('full', future({ awayTeamId: 'liberty', homeTeamId: 'wku' }), lib(), wku()),
  make(
    'road-game-with-headline',
    future({ awayTeamId: 'wku', homeTeamId: 'liberty' }),
    wku(),
    lib(),
    'Hilltoppers hit the road',
  ),
  make(
    'records-only',
    future({ awayTeamId: 'liberty', homeTeamId: 'wku' }),
    side('liberty', record('liberty', [10, 2])),
    side('wku', record('wku', [8, 4])),
  ),
  make(
    'one-team-lacks-a-streak-and-leader',
    future({ awayTeamId: 'mtsu', homeTeamId: 'wku' }),
    side('mtsu', fullRecord('mtsu', [5, 7], null)),
    wku(),
  ),
  make(
    'no-records-at-all',
    future({ awayTeamId: 'liberty', homeTeamId: 'wku' }),
    side('liberty', null),
    side('wku', null),
  ),
  make(
    'time-not-set-no-venue-no-tv',
    future({
      awayTeamId: 'liberty',
      homeTeamId: 'wku',
      timeTbd: true,
      venue: null,
      broadcast: null,
    }),
    lib(),
    wku(),
  ),
  make(
    'longest-names',
    future({
      awayTeamId: 'fiu',
      homeTeamId: 'mtsu',
      venue: 'Murphy Center, Murfreesboro, Tennessee',
      broadcast: 'ESPN+ / ESPN Unlimited',
    }),
    side(
      'fiu',
      fullRecord('fiu', [3, 17], 'L12'),
      leader('fiu', 'Bartholomew Featherstone-Hargrove', 'PPG', '21.4'),
    ),
    side(
      'mtsu',
      fullRecord('mtsu', [15, 5], 'W10'),
      leader('mtsu', 'Maximilian Wolfeschlegel', 'PPG', '19.9'),
    ),
    'Two teams headed in opposite directions this season',
  ),
  make(
    'no-logo-no-colors-broken-logo',
    future({ awayTeamId: 'plain', homeTeamId: 'broken' }),
    side('plain', fullRecord('plain', [6, 6])),
    side('broken', fullRecord('broken', [7, 5])),
  ),
  make(
    'football',
    future({
      sport: 'football',
      awayTeamId: 'wku',
      homeTeamId: 'latech',
      venue: 'Joe Aillet Stadium',
    }),
    side(
      'wku',
      fullRecord('wku', [6, 3], 'W2'),
      leader('wku', 'Cam Whitfield', 'PASS YDS', '2841'),
    ),
    side(
      'latech',
      fullRecord('latech', [4, 5], 'L1'),
      leader('latech', 'Omar Vance', 'PASS YDS', '2203'),
    ),
    null,
    'football',
  ),
];
