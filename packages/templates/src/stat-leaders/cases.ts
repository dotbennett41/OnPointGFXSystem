import type { Player } from '@extra-point/schema';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import { teams, type TemplateCase } from '../case-data.ts';
import { player } from '../player-card/cases.ts';
import type { CardStatsConfig, StatDef } from '../shared/stats.ts';
import { leadersFromParts, type LeaderEntry } from './from-schema.ts';

// Edge cases for template 10. Made-up players and values.

const mbb = mbbConfig as unknown as CardStatsConfig;
const ppg = mbb.stats['ppg'] as StatDef;
const pct = mbb.stats['fgPct'] as StatDef;

const NO_PHOTO = { headshot: { cutout: null, original: null, source: null } };
const who = (id: string, teamId: string, name: string, over: Partial<Player> = {}): Player =>
  player({
    id,
    teamId,
    displayName: name,
    firstName: name.split(' ')[0]!,
    lastName: name.split(' ').slice(1).join(' '),
    jersey: String(id.length),
    ...NO_PHOTO,
    ...over,
  });
const entry = (p: Player, value: number | string): LeaderEntry => ({
  player: p,
  team: teams[p.teamId]!,
  value,
});

const withPhoto = {
  headshot: { cutout: '/fixtures/headshots/sample.svg', original: null, source: 'espn' },
};
const wku = [
  who('wku-1', 'wku', 'Jordan Ellis', withPhoto),
  who('wku-2', 'wku', 'Devin Park', withPhoto),
  who('wku-3', 'wku', 'Marcus Hill', withPhoto),
  who('wku-4', 'wku', 'Caleb Stone', withPhoto),
  who('wku-5', 'wku', 'Aiden Cole', withPhoto),
];
const conference = [
  who('lib-1', 'liberty', 'Terrence Boyd'),
  who('wku-1', 'wku', 'Jordan Ellis', withPhoto),
  who('mtsu-1', 'mtsu', 'Quentin Rhodes'),
  who('fiu-1', 'fiu', 'Bartholomew Featherstone'),
  who('latech-1', 'latech', 'Omar Vance'),
];

const make = (id: string, parts: Parameters<typeof leadersFromParts>[0]): TemplateCase => ({
  id,
  template: 'stat-leaders',
  data: leadersFromParts(parts),
});
const values = [21.4, 18.4, 17.9, 15.2, 14.8];

export const leadersCases: TemplateCase[] = [
  make('team-with-headshots', {
    title: 'Points per game',
    stat: ppg,
    subtitle: "Western Kentucky · Men's basketball",
    entries: wku.map((p, i) => entry(p, values[i]!)),
  }),
  make('conference-with-logos', {
    title: 'Points per game',
    stat: ppg,
    subtitle: "Conference USA · Men's basketball",
    showTeam: true,
    entries: conference.map((p, i) => entry(p, values[i]!)),
  }),
  make('headline', {
    title: 'Points per game',
    stat: ppg,
    subtitle: 'Conference USA',
    showTeam: true,
    headline: 'Who is hottest in C-USA?',
    entries: conference.map((p, i) => entry(p, values[i]!)),
  }),
  make('percentages-with-a-tie', {
    title: 'Field goal percentage',
    stat: pct,
    subtitle: 'Conference USA',
    showTeam: true,
    entries: conference.map((p, i) => entry(p, [61.2, 58.4, 58.4, 55, 54.1][i]!)),
  }),
  make('three-leaders', {
    title: 'Points per game',
    stat: ppg,
    subtitle: "Western Kentucky · Men's basketball",
    entries: wku.slice(0, 3).map((p, i) => entry(p, values[i]!)),
  }),
  make('one-leader', {
    title: 'Points per game',
    stat: ppg,
    entries: [entry(wku[0]!, 21.4)],
  }),
  make('longest-name-and-title', {
    title: 'Three-point percentage',
    stat: pct,
    subtitle: "Conference USA · Men's basketball",
    showTeam: true,
    entries: [
      entry(who('fiu-9', 'fiu', 'Bartholomew Featherstone-Hargrove'), 48.2),
      entry(who('gw-9', 'gw', 'Maximilian Wolfeschlegel'), 45.1),
      entry(who('mtsu-9', 'mtsu', 'Al Li'), 44),
    ],
  }),
  make('no-logo-no-colors-broken-logo', {
    title: 'Points per game',
    stat: ppg,
    showTeam: true,
    entries: [
      entry(who('plain-1', 'plain', 'Sam Rowe'), 20.1),
      entry(who('broken-1', 'broken', 'Lee Okafor'), 19.5),
      entry(
        who('wku-9', 'wku', 'Dee Wells', {
          headshot: { cutout: '/fixtures/headshots/missing.svg', original: null, source: 'espn' },
        }),
        18,
      ),
    ],
  }),
];
