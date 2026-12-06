import type { Sport, Standings } from '@extra-point/schema';
import { prov, teams, type TemplateCase } from '../case-data.ts';
import { standingsFromTable } from './from-schema.ts';

// Edge cases for template 7. Made-up records. Team names are real so the long ones are the
// longest in the conference.

type Spec = [teamId: string, overall: [number, number], conference?: [number, number] | null];

const wl = (pair: [number, number]) => ({ wins: pair[0], losses: pair[1], ties: null });

function table(
  sport: Sport,
  specs: Spec[],
  extra: (index: number) => { gamesBack: number | null; points: number | null } = () => ({
    gamesBack: null,
    points: null,
  }),
  tieAt: number[] = [],
): Standings {
  let rank = 0;
  return {
    sport,
    conference: 'Conference USA',
    asOf: prov.fetchedAt,
    rows: specs.map(([teamId, overall, conference], i) => {
      // A tie keeps the rank of the row before it.
      if (!tieAt.includes(i)) rank = i + 1;
      return {
        teamId,
        rank,
        overall: wl(overall),
        conference: conference === null ? null : wl(conference ?? [0, 0]),
        ...extra(i),
        prov,
      };
    }),
    prov,
  };
}

const build = (
  standings: Standings,
  headline: string | null = null,
  sportLabel = "Men's basketball",
) => standingsFromTable({ standings, teams, homeTeamId: 'wku', sportLabel, headline });

const FOURTEEN: Spec[] = [
  ['liberty', [18, 3], [9, 0]],
  ['jsu', [15, 6], [8, 1]],
  ['latech', [14, 8], [7, 2]],
  ['shsu', [13, 8], [6, 3]],
  ['mtsu', [12, 9], [6, 3]],
  ['wku', [11, 10], [5, 4]],
  ['utep', [10, 11], [4, 5]],
  ['ksu', [10, 12], [4, 5]],
  ['nmsu', [9, 12], [3, 6]],
  ['del', [8, 13], [3, 6]],
  ['fiu', [7, 14], [2, 7]],
  ['plain', [6, 15], [2, 7]],
  ['blend', [5, 16], [1, 8]],
  ['lime', [3, 18], [0, 9]],
];

const EIGHT: Spec[] = FOURTEEN.slice(0, 8);

export const standingsCases: TemplateCase[] = [
  { id: 'eight-rows', template: 'standings', data: build(table('mbb', EIGHT)) },
  {
    id: 'four-rows',
    template: 'standings',
    data: build(table('mbb', FOURTEEN.slice(3, 7))),
  },
  {
    id: 'fourteen-rows-ties',
    template: 'standings',
    // Rows 4-5 and 7-8 are tied, so they print T4 and T7.
    data: build(table('mbb', FOURTEEN, undefined, [4, 7])),
  },
  {
    id: 'fourteen-rows-headline',
    template: 'standings',
    data: build(
      table('mbb', FOURTEEN),
      'Around Conference USA: who is in the tournament race and who is out of it',
    ),
  },
  {
    id: 'nine-rows-two-columns',
    template: 'standings',
    data: build(table('wbb', FOURTEEN.slice(0, 9)), 'Week 6 standings', "Women's basketball"),
  },
  {
    id: 'baseball-games-back',
    template: 'standings',
    data: build(
      table(
        'baseball',
        EIGHT.map(([id, , conf]) => [id, [30, 20], conf] as Spec),
        (i) => ({ gamesBack: i === 0 ? 0 : i * 1.5, points: null }),
      ),
      null,
      'Baseball',
    ),
  },
  {
    id: 'soccer-points',
    template: 'standings',
    data: build(
      table(
        'wsoccer',
        EIGHT.map(([id, , conf]) => [id, [9, 4], conf] as Spec),
        (i) => ({ gamesBack: null, points: 28 - i * 3 }),
      ),
      null,
      "Women's soccer",
    ),
  },
  {
    id: 'overall-only',
    template: 'standings',
    // Volleyball: ESPN has no conference record, so the table is ordered by overall record.
    data: build(
      table(
        'volleyball',
        EIGHT.map(([id, overall]) => [id, overall, null] as Spec),
      ),
      null,
      'Volleyball',
    ),
  },
  {
    id: 'home-team-not-in-table',
    template: 'standings',
    data: build(table('mbb', FOURTEEN.filter(([id]) => id !== 'wku').slice(0, 8))),
  },
  {
    id: 'no-logos-no-colors',
    template: 'standings',
    data: build(
      table('mbb', [
        ['plain', [8, 2], [5, 0]],
        ['broken', [7, 3], [4, 1]],
        ['blend', [6, 4], [3, 2]],
        ['wku', [5, 5], [2, 3]],
      ]),
    ),
  },
  {
    id: 'longest-names',
    template: 'standings',
    data: build(
      table('mbb', [
        ['fiu', [12, 3], [7, 0]],
        ['gw', [11, 4], [6, 1]],
        ['mtsu', [10, 5], [5, 2]],
        ['nmsu', [9, 6], [4, 3]],
        ['latech', [8, 7], [3, 4]],
        ['wku', [7, 8], [2, 5]],
      ]),
    ),
  },
];
