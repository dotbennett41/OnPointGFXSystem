// The pieces of a graphic a producer can point at. Each template marks them in its HTML with
// `data-xp-slot="<id>"` (additive: nothing about how a template draws depends on it), and lists them
// here with what kind of piece each is, which is what decides the menu the control app offers.
// A test keeps this list and the HTML in step, so a template cannot gain or lose a click target
// without the list saying so.
//
//   player  a person: swap them, change where their stats come from
//   team    a team: change which team
//   text    typed text: edit it (`field` is the name under which the item keeps it)
//   game    a game: pick another
//   sport   a table that belongs to a sport: pick another sport
//   rows    a list of rows: how many, and for leaders which stat
//   piece   an optional piece that can only be hidden (`hides` is its data field)

export type SlotKind = 'player' | 'team' | 'text' | 'game' | 'sport' | 'rows' | 'piece';

export interface SlotDef {
  /** The value of `data-xp-slot` in the template's HTML. */
  id: string;
  kind: SlotKind;
  /** What the piece is called in the menu: "Left player". */
  label: string;
  /** For `player`: which side of a two-player template, or null for a single player. */
  side?: 'left' | 'right';
  /** For `text`: the name under which the item keeps what was typed. */
  field?: string;
  /** For `piece` and `rows`: the data field that Hide turns off. */
  hides?: string;
}

const headline: SlotDef = { id: 'headline', kind: 'text', label: 'Headline', field: 'headline' };

export const TEMPLATE_SLOTS: Readonly<Record<string, readonly SlotDef[]>> = {
  'lower-third-name': [
    { id: 'name', kind: 'text', label: 'Name', field: 'name' },
    { id: 'title', kind: 'text', label: 'Title', field: 'title' },
    { id: 'team', kind: 'team', label: 'Team' },
  ],
  'lower-third-topic': [
    { id: 'topic', kind: 'text', label: 'Topic', field: 'topic' },
    { id: 'label', kind: 'text', label: 'Label', field: 'label' },
    { id: 'team', kind: 'team', label: 'Team' },
  ],
  'corner-bug': [{ id: 'label', kind: 'text', label: 'Label', field: 'label' }],
  'full-screen-text': [
    { id: 'text', kind: 'text', label: 'Text', field: 'text' },
    { id: 'attribution', kind: 'text', label: 'Attribution', field: 'attribution' },
    { id: 'team', kind: 'team', label: 'Team or player' },
  ],
  'final-score': [
    headline,
    { id: 'game', kind: 'game', label: 'Game' },
    { id: 'line', kind: 'piece', label: 'Line score', hides: 'lineScore' },
    { id: 'detail', kind: 'piece', label: 'Detail line', hides: 'detail' },
  ],
  standings: [headline, { id: 'table', kind: 'sport', label: 'Standings' }],
  'around-the-conference': [headline, { id: 'games', kind: 'sport', label: 'Scores' }],
  'upcoming-schedule': [
    headline,
    { id: 'team', kind: 'team', label: 'Team' },
    { id: 'rows', kind: 'rows', label: 'Games' },
  ],
  'matchup-preview': [
    headline,
    { id: 'game', kind: 'game', label: 'Game' },
    { id: 'rows', kind: 'rows', label: 'Comparison rows', hides: 'rows' },
  ],
  'stat-leaders': [headline, { id: 'rows', kind: 'rows', label: 'Leaders' }],
  'player-card': [
    { id: 'player', kind: 'player', label: 'Player' },
    { id: 'stats', kind: 'rows', label: 'Stats', hides: 'stats' },
  ],
  'head-to-head': [
    { id: 'left-player', kind: 'player', label: 'Left player', side: 'left' },
    { id: 'right-player', kind: 'player', label: 'Right player', side: 'right' },
    { id: 'stats', kind: 'rows', label: 'Stats' },
  ],
};

export const slotsOf = (template: string): readonly SlotDef[] => TEMPLATE_SLOTS[template] ?? [];

/** The slot ids written in a template's HTML, in document order. */
export function slotIdsInHtml(html: string): string[] {
  // A piece may be drawn in more than one place (a team's rows sit in each team's pane), so an id can
  // repeat in the HTML. Each id is listed once.
  return [...new Set([...html.matchAll(/data-xp-slot="([^"]+)"/g)].map((m) => m[1]!))];
}
