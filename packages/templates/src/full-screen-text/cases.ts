import { teams, type TemplateCase } from '../case-data.ts';
import { player } from '../player-card/cases.ts';
import { textFromInput } from './from-schema.ts';
import type { FullScreenTextData } from './data.ts';

// Edge cases for template 11.

const make = (
  id: string,
  kind: FullScreenTextData['kind'],
  text: string,
  attribution: string | null,
  team: string | null,
): TemplateCase => ({
  id,
  template: 'full-screen-text',
  data: textFromInput({ kind, text, attribution, team: team ? teams[team]! : null }),
});

const LONG_QUOTE =
  'We talked all week about getting stops, and the guys went out there and did it for forty minutes. I could not be prouder of how this group keeps showing up when it gets hard, and that is the thing that is going to carry us through the conference tournament.';

const withPlayer = (id: string, over: Parameters<typeof player>[0], attribution: string | null) =>
  ({
    id,
    template: 'full-screen-text',
    data: textFromInput({
      kind: 'quote',
      text: 'We play for each other, and that is the whole thing.',
      attribution,
      player: { player: player(over), team: teams['wku']! },
    }),
  }) satisfies TemplateCase;

export const textCases: TemplateCase[] = [
  withPlayer('quote-player', {}, null),
  withPlayer(
    'quote-player-no-photo',
    { headshot: { cutout: null, original: null, source: 'espn' } },
    null,
  ),
  make(
    'quote',
    'quote',
    'We play for each other, and that is the whole thing.',
    'Coach Rivera',
    'wku',
  ),
  make('quote-no-attribution', 'quote', 'Defense wins championships.', null, null),
  make(
    'quote-very-long',
    'quote',
    LONG_QUOTE,
    'Head coach, after the win over Middle Tennessee',
    'mtsu',
  ),
  make('stat', 'stat', '28 points', 'Jordan Ellis, season high', 'wku'),
  make('stat-number-only', 'stat', '17-3', null, null),
  make(
    'stat-long',
    'stat',
    'Third straight conference win',
    'Longest streak since 2019',
    'liberty',
  ),
  make(
    'note',
    'note',
    'Tonight: the Hilltoppers host Louisiana Tech at 7 p.m. Central. Doors open at 5:30. Students get in free with an ID.',
    null,
    null,
  ),
  make(
    'note-very-long',
    'note',
    `${LONG_QUOTE} ${LONG_QUOTE}`,
    'Notes from the press conference',
    null,
  ),
  make(
    'no-logo-no-colors',
    'quote',
    'It starts in the offseason.',
    'Missouri State assistant',
    'plain',
  ),
  make('broken-logo', 'stat', '4 straight', 'Home wins', 'broken'),
  make('one-unbreakable-word', 'quote', 'Wolfeschlegelsteinhausenberger', 'Anonymous', null),
];
