import { playerGames, type Sport } from '@extra-point/schema';
import { formatWhen, manifests } from '@extra-point/templates/src/data.ts';
import { slotsOf, type SlotDef } from '@extra-point/templates/src/slots.ts';
import { homeTeamId, type RundownEnv } from './env.ts';
import type { GameRef, RundownItem } from './item.ts';
import { KINDS } from './kinds.ts';
import { playerChoice, playerIdOn, sameTeamAsLeft, type Side } from './roster.ts';

// The menu for one piece of a graphic: what a producer can change about the thing they clicked.
// It is a plain function of the item and the piece, so it is tested without a page. Every entry
// that changes the item carries `apply`, which returns the change to make; the screen writes it
// through the editor, so each choice is one undo step.

export type Patch = Partial<Omit<RundownItem, 'id' | 'template'>>;

export interface ChoiceOption {
  value: string;
  label: string;
}

export type PieceEntry =
  /** One of several: a stat source, a team, a game, a number of rows. */
  | {
      type: 'choice';
      id: string;
      label: string;
      current: string;
      options: ChoiceOption[];
      apply(value: string): Patch;
    }
  /** Typed text. */
  | {
      type: 'text';
      id: string;
      label: string;
      value: string;
      softMax: number;
      multiline: boolean;
      apply(value: string): Patch;
    }
  /** Opens the swap-player panel for this side. */
  | { type: 'swap'; id: string; label: string; side: Side }
  /** A one-step change: hide this piece, put the right player on the left player's team. */
  | { type: 'action'; id: string; label: string; apply(): Patch }
  /** Goes to Review, where a photo or a number is fixed. */
  | { type: 'review'; id: string; label: string }
  /** A copy of the item just after it (for a player card, with the next player on the team). */
  | { type: 'copy'; id: string; label: string; shortcut: string };

export interface PieceMenu {
  slot: SlotDef;
  title: string;
  entries: PieceEntry[];
}

export const gameLabel = (env: RundownEnv, id: string) => {
  const g = env.snapshot.games[id];
  if (!g) return id;
  const s = (t: string) => env.season.teams[t]?.school ?? t;
  return `${formatWhen(g.date, env.timezone).date} · ${s(g.awayTeamId)} at ${s(g.homeTeamId)}${g.score ? ` (${g.score.away}-${g.score.home})` : ''}`;
};

const setParams = (item: RundownItem, next: Record<string, unknown>): Patch => ({
  params: { ...item.params, ...next },
});

function gameEntry(item: RundownItem, env: RundownEnv): PieceEntry | null {
  const ref = item.params['game'] as GameRef | undefined;
  if (!ref || !item.sport) return null;
  const sport = item.sport;
  const home = homeTeamId(env);
  const school = env.season.teams[home]?.school ?? home;
  const games = Object.values(env.snapshot.games)
    .filter((g) => g.sport === sport)
    .sort((a, b) => b.date.localeCompare(a.date));
  return {
    type: 'choice',
    id: 'game',
    label: 'Game',
    current: 'id' in ref ? `id:${ref.id}` : ref.name === 'lastGame' ? 'last' : 'next',
    options: [
      { value: 'last', label: `${school}’s last game (found each week)` },
      { value: 'next', label: `${school}’s next game (found each week)` },
      ...games.map((g) => ({ value: `id:${g.id}`, label: gameLabel(env, g.id) })),
    ],
    apply: (v) =>
      setParams(item, {
        game:
          v === 'last'
            ? { name: 'lastGame', team: home, sport }
            : v === 'next'
              ? { name: 'nextGame', team: home, sport }
              : { id: v.slice(3) },
      }),
  };
}

function sourceEntry(
  item: RundownItem,
  side: Side,
  env: RundownEnv,
  label: string,
): PieceEntry | null {
  const choice = playerChoice(item, side);
  if (!choice) return null;
  let games: ChoiceOption[] = [];
  const playerId = playerIdOn(item, side, env);
  if (playerId)
    games = playerGames({ season: env.season, snapshot: env.snapshot }, playerId).map((g) => ({
      value: g.game.id,
      label: gameLabel(env, g.game.id),
    }));
  return {
    type: 'choice',
    id: side ? `source-${side}` : 'source',
    label,
    current: choice.which,
    options: [
      { value: 'season', label: 'The season' },
      { value: 'last', label: 'Most recent game' },
      ...games,
    ],
    apply: (v) =>
      side
        ? setParams(item, { [side]: { ...(item.params[side] as object), which: v } })
        : setParams(item, { which: v }),
  };
}

const countEntry = (item: RundownItem, label: string, max: number): PieceEntry | null =>
  'count' in item.params
    ? {
        type: 'choice',
        id: 'count',
        label,
        current: item.params['count'] === null ? '' : String(item.params['count']),
        options: [
          { value: '', label: 'Standard' },
          ...Array.from({ length: max }, (_, i) => ({
            value: String(i + 1),
            label: String(i + 1),
          })),
        ],
        apply: (v) => setParams(item, { count: v === '' ? null : Number(v) }),
      }
    : null;

function teamEntry(item: RundownItem, env: RundownEnv): PieceEntry | null {
  if (!('team' in item.params) || 'category' in item.params) return null;
  const teams = Object.values(env.season.teams).sort((a, b) => a.school.localeCompare(b.school));
  return {
    type: 'choice',
    id: 'team',
    label: 'Team',
    current: String(item.params['team'] ?? ''),
    options: [
      { value: '', label: item.template === 'upcoming-schedule' ? 'Home team' : 'None' },
      ...teams.map((t) => ({ value: t.id, label: t.school })),
    ],
    // Another team means another set of players: the one chosen before no longer belongs.
    apply: (v) =>
      setParams(item, { team: v || null, ...('player' in item.params ? { player: null } : {}) }),
  };
}

/** A quote can show one of a team's players in place of the logo. Offered once a team is chosen. */
function quotePlayerEntry(item: RundownItem, env: RundownEnv): PieceEntry | null {
  const teamId = item.params['team'];
  if (item.template !== 'full-screen-text' || typeof teamId !== 'string' || !teamId) return null;
  const sports = env.sports;
  const people = Object.values(env.season.players)
    .filter((p) => p.teamId === teamId && sports[p.sport])
    .sort(
      (a, b) =>
        a.sport.localeCompare(b.sport) ||
        (Number(a.jersey) || 999) - (Number(b.jersey) || 999) ||
        a.displayName.localeCompare(b.displayName),
    );
  if (people.length === 0) return null;
  return {
    type: 'choice',
    id: 'quote-player',
    label: 'Show a player',
    current: String(item.params['player'] ?? ''),
    options: [
      { value: '', label: 'No, the team logo' },
      ...people.map((p) => ({
        value: p.id,
        label: `${p.displayName}${p.jersey ? ` · #${p.jersey}` : ''} · ${sports[p.sport]?.label ?? p.sport}`,
      })),
    ],
    apply: (v) => setParams(item, { player: v || null }),
  };
}

function hideEntry(item: RundownItem, slot: SlotDef): PieceEntry | null {
  if (!slot.hides) return null;
  const field = slot.hides;
  const hidden = item.hidden.includes(field);
  return {
    type: 'action',
    id: `hide-${slot.id}`,
    label: `${hidden ? 'Show' : 'Hide'} the ${slot.label.toLowerCase()}`,
    apply: () => ({
      hidden: hidden ? item.hidden.filter((h) => h !== field) : [...item.hidden, field],
    }),
  };
}

function leaderEntries(item: RundownItem, env: RundownEnv): PieceEntry[] {
  if (!('category' in item.params) || !item.sport) return [];
  const leaders = (env.sports[item.sport]?.config?.leaders ?? {}) as Record<
    string,
    { label: string }
  >;
  return [
    {
      type: 'choice',
      id: 'category',
      label: 'Stat',
      current: String(item.params['category']),
      options: Object.entries(leaders).map(([value, def]) => ({ value, label: def.label })),
      apply: (v) => setParams(item, { category: v }),
    },
    {
      type: 'choice',
      id: 'scope',
      label: 'Who',
      current: String(item.params['scope']),
      options: [
        { value: 'team', label: 'The team' },
        { value: 'conference', label: 'The conference' },
        { value: 'national', label: 'The nation' },
      ],
      apply: (v) => setParams(item, { scope: v }),
    },
  ];
}

/** The menu for a piece, or null when the template has no such piece. */
export function pieceMenu(item: RundownItem, slotId: string, env: RundownEnv): PieceMenu | null {
  const slot = slotsOf(item.template).find((s) => s.id === slotId);
  const kind = KINDS[item.template];
  if (!slot || !kind) return null;
  const entries: PieceEntry[] = [];
  const add = (entry: PieceEntry | null) => entry && entries.push(entry);

  switch (slot.kind) {
    case 'player': {
      const side = slot.side ?? null;
      entries.push({ type: 'swap', id: 'swap', label: 'Swap player', side });
      if (side === 'right' && sameTeamAsLeft(item, env))
        entries.push({
          type: 'action',
          id: 'same-team',
          label: 'Make the right player the same team',
          apply: () => {
            const mate = sameTeamAsLeft(item, env);
            return mate
              ? setParams(item, {
                  right: { ...(item.params['right'] as object), player: { id: mate } },
                })
              : {};
          },
        });
      add(sourceEntry(item, side, env, 'Stats from'));
      entries.push({ type: 'review', id: 'review', label: 'Use my own photo…' });
      entries.push({
        type: 'copy',
        id: 'copy',
        label: 'Copy to the next item',
        shortcut: 'Ctrl D',
      });
      break;
    }
    case 'team':
      add(teamEntry(item, env));
      add(quotePlayerEntry(item, env));
      break;
    case 'text': {
      const field = slot.field!;
      const limits = manifests[item.template]?.editable.find((f) => f.field === field);
      entries.push({
        type: 'text',
        id: `text-${field}`,
        label: slot.label,
        value: item.text[field] ?? '',
        softMax: limits?.softMaxChars ?? 80,
        multiline: (limits?.maxLines ?? 1) > 1,
        apply: (v) => ({ text: { ...item.text, [field]: v } }),
      });
      if (item.template === 'full-screen-text' && slot.id === 'text')
        entries.push({
          type: 'choice',
          id: 'style',
          label: 'Style',
          current: String(item.params['kind']),
          options: [
            { value: 'quote', label: 'Quote' },
            { value: 'stat', label: 'Stat' },
            { value: 'note', label: 'Note' },
          ],
          apply: (v) => setParams(item, { kind: v }),
        });
      // A player's sport sets the background. Without a player the producer can choose one.
      if (item.template === 'full-screen-text' && slot.id === 'text' && !item.params['player'])
        entries.push({
          type: 'choice',
          id: 'background',
          label: 'Background',
          current: item.sport ?? '',
          options: [
            { value: '', label: 'Plain' },
            ...Object.entries(env.sports).map(([value, info]) => ({ value, label: info.label })),
          ],
          apply: (v) => ({ sport: (v || null) as Sport | null }),
        });
      break;
    }
    case 'game':
      add(gameEntry(item, env));
      break;
    case 'sport': {
      const sports = Object.entries(env.sports) as [Sport, { label: string }][];
      entries.push({
        type: 'choice',
        id: 'sport',
        label: 'Sport',
        current: item.sport ?? '',
        options: sports.map(([value, info]) => ({ value, label: info.label })),
        apply: (v) => ({ sport: v as Sport, params: kind.defaults(env, v as Sport) }),
      });
      break;
    }
    case 'rows': {
      if (item.template === 'head-to-head') {
        add(sourceEntry(item, 'left', env, 'Left player’s stats from'));
        add(sourceEntry(item, 'right', env, 'Right player’s stats from'));
      } else if (item.template === 'player-card') add(sourceEntry(item, null, env, 'Stats from'));
      for (const entry of leaderEntries(item, env)) entries.push(entry);
      add(
        countEntry(
          item,
          item.template === 'upcoming-schedule' ? 'How many games' : 'How many rows',
          item.template === 'stat-leaders' ? 5 : 6,
        ),
      );
      add(hideEntry(item, slot));
      break;
    }
    case 'piece':
      add(hideEntry(item, slot));
      break;
  }
  return { slot, title: slot.label, entries };
}

// ---------------------------------------------------------------------------------------------
// The path bar: the choices that describe the whole graphic, in the order a producer thinks of them
// (what graphic, which sport, then what it is about). Each is a dropdown that writes through the
// same patches as the piece menus, so there is one way to change a thing and one undo step for it.

export interface Crumb {
  id: string;
  /** The small capitals above the value: "STATS FROM". */
  label: string;
  /** What it shows now. */
  value: string;
  /** For a dropdown: its choices; for a read-only crumb, none. */
  options?: ChoiceOption[];
  current?: string;
  apply?(value: string): Patch;
  /** For the people on a player graphic: who, and which piece opens the swap panel. */
  people?: { side: Side; slotId: string; name: string }[];
}

const surname = (full: string) => full.trim().split(/\s+/).at(-1) ?? full;

const choiceOf = (item: RundownItem, slotId: string, entryId: string, env: RundownEnv) => {
  const entry = pieceMenu(item, slotId, env)?.entries.find((e) => e.id === entryId);
  return entry && entry.type === 'choice' ? entry : null;
};

const asCrumb = (id: string, label: string, entry: ReturnType<typeof choiceOf>): Crumb | null =>
  entry
    ? {
        id,
        label,
        value: entry.options.find((o) => o.value === entry.current)?.label ?? entry.current,
        options: entry.options,
        current: entry.current,
        apply: entry.apply,
      }
    : null;

/** The dropdowns and buttons after "Graphic" on the path bar, for this item. */
export function contextCrumbs(item: RundownItem, env: RundownEnv, about: string): Crumb[] {
  const out: Crumb[] = [];
  const push = (crumb: Crumb | null) => crumb && out.push(crumb);
  switch (item.template) {
    case 'player-card':
    case 'head-to-head': {
      const side = item.template === 'head-to-head' ? 'left' : null;
      const entry = choiceOf(item, 'stats', side ? 'source-left' : 'source', env);
      if (entry) {
        const crumb = asCrumb('stats-from', 'Stats from', entry)!;
        // One choice for the whole graphic: both players of a Head to head follow it.
        crumb.value = entry.options.find((o) => o.value === entry.current)?.label ?? entry.current;
        crumb.apply = (v) =>
          side
            ? setParams(item, {
                left: { ...(item.params['left'] as object), which: v },
                right: { ...(item.params['right'] as object), which: v },
              })
            : entry.apply(v);
        out.push(crumb);
      }
      const sides = item.template === 'head-to-head' ? (['left', 'right'] as const) : [null];
      out.push({
        id: 'players',
        label: 'Players',
        value: '',
        people: sides.map((s) => {
          const id = playerIdOn(item, s, env);
          const person = id ? (env.season.players[id] ?? env.snapshot.guestPlayers[id]) : null;
          return {
            side: s,
            slotId: s ? `${s}-player` : 'player',
            name: person ? surname(person.displayName) : 'Choose',
          };
        }),
      });
      break;
    }
    case 'final-score':
    case 'matchup-preview':
      push(asCrumb('game', 'Game', choiceOf(item, 'game', 'game', env)));
      break;
    case 'standings':
      push(asCrumb('sport', 'Sport', choiceOf(item, 'table', 'sport', env)));
      break;
    case 'around-the-conference':
      push(asCrumb('sport', 'Sport', choiceOf(item, 'games', 'sport', env)));
      break;
    case 'upcoming-schedule':
      push(asCrumb('team', 'Team', choiceOf(item, 'team', 'team', env)));
      break;
    case 'stat-leaders':
      push(asCrumb('stat', 'Stat', choiceOf(item, 'rows', 'category', env)));
      push(asCrumb('who', 'Who', choiceOf(item, 'rows', 'scope', env)));
      break;
    default:
      out.push({ id: 'about', label: 'About', value: about });
  }
  return out;
}
