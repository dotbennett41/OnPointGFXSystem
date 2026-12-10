import type { Game, TeamRecord } from '@extra-point/schema';
import { finalScoreFromGame } from './final-score/from-schema.ts';
import { nameFromInput } from './lower-third-name/from-schema.ts';
import { game, prov, teams, type TemplateCase } from './case-data.ts';
import { aroundCases } from './around-the-conference/cases.ts';
import { scheduleCases } from './upcoming-schedule/cases.ts';
import { standingsCases } from './standings/cases.ts';
import { topicCases } from './lower-third-topic/cases.ts';
import { bugCases } from './corner-bug/cases.ts';
import { textCases } from './full-screen-text/cases.ts';
import { playerCardCases } from './player-card/cases.ts';
import { headToHeadCases } from './head-to-head/cases.ts';
import { leadersCases } from './stat-leaders/cases.ts';
import { matchupCases } from './matchup-preview/cases.ts';

export type { TemplateCase } from './case-data.ts';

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

const score = (g: Game, headline: string | null = null) =>
  finalScoreFromGame({ game: g, teams, records, headline, timezone: 'America/New_York' });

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
    data: nameFromInput({ name: 'Sam Rivera', title: 'Play-by-play', team: teams['wku'] }),
  },
  { id: 'name-only', template: 'lower-third-name', data: nameFromInput({ name: 'Jordan Ellis' }) },
  {
    id: 'twenty-four-characters',
    template: 'lower-third-name',
    data: nameFromInput({
      name: 'Bartholomew Featherstone',
      title: 'Sideline reporter',
      team: teams['mtsu'],
    }),
  },
  {
    id: 'very-long-name-and-title',
    template: 'lower-third-name',
    data: nameFromInput({
      name: 'Bartholomew Featherstone-Hargrove III',
      title: 'Associate head coach and director of player development',
      team: teams['fiu'],
    }),
  },
  {
    id: 'accents',
    template: 'lower-third-name',
    data: nameFromInput({ name: 'José Núñez-Peña', title: 'Análisis', team: teams['liberty'] }),
  },
  {
    id: 'team-no-logo-no-colors',
    template: 'lower-third-name',
    data: nameFromInput({ name: 'Sam Rivera', title: 'Guest', team: teams['plain'] }),
  },
  {
    id: 'one-unbreakable-word',
    template: 'lower-third-name',
    data: nameFromInput({
      name: 'Wolfeschlegelsteinhausenbergerdorff',
      title: null,
      team: teams['wku'],
    }),
  },
];

const baseCases: TemplateCase[] = [
  ...finalScoreCases,
  ...lowerThirdCases,
  ...standingsCases,
  ...aroundCases,
  ...scheduleCases,
  ...topicCases,
  ...bugCases,
  ...textCases,
  ...playerCardCases,
  ...headToHeadCases,
  ...leadersCases,
  ...matchupCases,
];

// The nine full-screen templates once more, each on its sport's background (the court). They are the
// densest case of each, so a theme with a picture behind the graphics is checked where text is tightest.
const ON_COURT: Record<string, string> = {
  'final-score': 'headline',
  'matchup-preview': 'full',
  'head-to-head': 'basketball-season',
  'player-card': 'basketball-season',
  'stat-leaders': 'headline',
  'upcoming-schedule': 'six-games-headline',
  'around-the-conference': 'four-games',
  standings: 'fourteen-rows-headline',
  'full-screen-text': 'quote',
};
const courtCases: TemplateCase[] = Object.entries(ON_COURT).flatMap(([template, id]) => {
  const found = baseCases.find((c) => c.template === template && c.id === id);
  return found
    ? [{ id: 'on-court', template, data: { ...(found.data as object), sport: 'mbb' } }]
    : [];
});

export const allCases: TemplateCase[] = [...baseCases, ...courtCases];
export const caseTeams = teams;
