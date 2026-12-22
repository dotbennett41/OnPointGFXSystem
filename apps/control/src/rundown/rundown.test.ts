import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import showTemplateJson from '../../../../config/show-template.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { memoryBackend, openStore } from '../state/index.ts';
import { createEditor } from './editor.ts';
import { chipText, choose, tidy } from './motion-choice.ts';
import type { RundownEnv } from './env.ts';
import { newBlank, newItem, RundownItem } from './item.ts';
import { KIND_LIST, KINDS } from './kinds.ts';
import { resolveItem, summarize } from './resolve.ts';
import { seedRundown, ShowTemplate } from './show-template.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const env: RundownEnv = {
  season,
  snapshot,
  timezone: 'America/Chicago',
  assetUrl: (p) => `/data/${p}`,
  showLogo: '/themes/studio-gray/assets/show-logo.svg',
  sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
};

let n = 0;
const id = () => `i${++n}`;
const make = (template: string, overrides: Partial<RundownItem> = {}): RundownItem => {
  const kind = KINDS[template]!;
  const sport = kind.needsSport ? ('mbb' as const) : null;
  return {
    ...newItem(id(), template, sport, kind.defaults(env, sport)),
    ...overrides,
  };
};

describe('every template can be made into an item', () => {
  it('has a kind for each of the 12 templates, with matching ids', () => {
    expect(KIND_LIST.map((k) => k.template).sort()).toEqual(
      [
        'around-the-conference',
        'corner-bug',
        'final-score',
        'full-screen-text',
        'head-to-head',
        'lower-third-name',
        'lower-third-topic',
        'matchup-preview',
        'player-card',
        'stat-leaders',
        'standings',
        'upcoming-schedule',
      ].sort(),
    );
  });

  it('default choices for every kind pass that kind’s own check', () => {
    for (const kind of KIND_LIST) {
      const sport = kind.needsSport ? ('mbb' as const) : null;
      expect(kind.params.safeParse(kind.defaults(env, sport)).success, kind.template).toBe(true);
    }
  });
});

describe('resolving items against the snapshot', () => {
  it('the last final score is ready and goes on the full layer', () => {
    const r = resolveItem(make('final-score'), env);
    expect(r.status).toBe('ready');
    expect(r.layer).toBe('full');
    expect(r.title).toBe('Final: Liberty 79, Western Kentucky 82');
    expect(r.graphic?.template).toBe('final-score');
  });

  it('a full-screen graphic carries its item’s sport, for the background; a lower third does not', () => {
    const full = resolveItem(make('final-score'), env);
    expect((full.graphic?.data as { sport?: string }).sport).toBe('mbb');
    const standings = resolveItem(make('standings'), env);
    expect((standings.graphic?.data as { sport?: string } | undefined)?.sport).toBe('mbb');
    const lower = resolveItem(make('lower-third-name', { text: { name: 'Sam Rivera' } }), env);
    expect((lower.graphic?.data as { sport?: string } | undefined)?.sport).toBeUndefined();
  });

  it('the graphic id is per item, so two items on one game do not collide', () => {
    const a = resolveItem(make('final-score'), env);
    const b = resolveItem(make('final-score'), env);
    expect(a.graphic?.id).not.toBe(b.graphic?.id);
  });

  it('a game that was not played cannot be a final score', () => {
    const r = resolveItem(
      make('final-score', { params: { game: { id: 'mbb-2027-02-14-mtsu-wku' } } }),
      env,
    );
    expect(r.status).toBe('blocked');
    expect(r.reasons[0]!.text).toBe('That game has not been played yet.');
    expect(r.graphic).toBeNull();
  });

  it('a game that is not in the data says so', () => {
    const r = resolveItem(make('final-score', { params: { game: { id: 'nope' } } }), env);
    expect(r.reasons[0]!.text).toMatch(/not in this week’s data/);
  });

  it('the next game is found each week, and a preview is built from it', () => {
    const r = resolveItem(make('matchup-preview'), env);
    expect(r.status === 'ready' || r.status === 'warning').toBe(true);
    expect(r.title).toContain('Middle Tennessee');
  });

  it('a resolver with no answer names the team and what is missing', () => {
    const quiet: RundownEnv = {
      ...env,
      snapshot: { ...snapshot, games: {} },
    };
    const r = resolveItem(make('final-score'), quiet);
    expect(r.status).toBe('blocked');
    expect(r.reasons[0]!.text).toBe('Western Kentucky has no final game in this week’s data.');
  });

  it('standings, schedule and stat leaders resolve for the sport', () => {
    for (const template of ['standings', 'upcoming-schedule']) {
      const r = resolveItem(make(template), env);
      expect(['ready', 'warning'], template).toContain(r.status);
      expect(r.graphic, template).not.toBeNull();
    }
    const leaders = resolveItem(
      make('stat-leaders', { params: { category: 'ppg', scope: 'conference', count: null } }),
      env,
    );
    expect(['ready', 'warning']).toContain(leaders.status);
  });

  it('a sport that is not in season blocks an item that needs one', () => {
    const r = resolveItem(make('standings', { sport: null }), env);
    expect(r.status).toBe('blocked');
    expect(r.reasons[0]!.text).toBe('Pick a sport for this item.');
  });

  it('an unknown template and damaged choices are blocked, not thrown', () => {
    expect(resolveItem(newItem('x', 'nope', null), env).reasons[0]!.text).toMatch(
      /no template called/,
    );
    const damaged = resolveItem(make('final-score', { params: { game: 5 } }), env);
    expect(damaged.status).toBe('blocked');
    expect(damaged.reasons[0]!.text).toMatch(/choices are damaged/);
  });
});

describe('typed text', () => {
  it('a lower third with no name is blocked and says what to do', () => {
    const r = resolveItem(make('lower-third-name'), env);
    expect(r.status).toBe('blocked');
    expect(r.reasons[0]!.text).toBe('Type the text first.');
  });

  it('typed text is trimmed into the data and names the item in the list', () => {
    const r = resolveItem(
      make('lower-third-name', { text: { name: '  Sam Rivera ', title: 'Play-by-play' } }),
      env,
    );
    expect(r.status).toBe('ready');
    expect(r.layer).toBe('lower');
    expect(r.title).toBe('Lower third: Sam Rivera');
    expect(r.graphic?.data).toMatchObject({ name: 'Sam Rivera', title: 'Play-by-play' });
  });

  it('a headline is used by the templates that have one, and hiding it turns it off', () => {
    const item = make('final-score', { text: { headline: 'Big road win' } });
    expect(resolveItem(item, env).graphic?.data).toMatchObject({ headline: 'Big road win' });
    const hidden = resolveItem({ ...item, hidden: ['headline'] }, env);
    expect(hidden.graphic?.data).toMatchObject({ headline: null });
  });

  it('hiding a field the template cannot do without is ignored', () => {
    const item = make('final-score', { hidden: ['home', 'away'] });
    expect(resolveItem(item, env).graphic?.data).toMatchObject({
      home: { name: 'Western Kentucky' },
    });
  });

  it('text longer than the template likes is a warning, not a block', () => {
    const r = resolveItem(make('lower-third-topic', { text: { topic: 'x'.repeat(80) } }), env);
    expect(r.status).toBe('warning');
    expect(r.reasons.map((x) => x.text).join()).toMatch(/Topic is 80 characters/);
  });

  it('a full-screen quote with a team keeps the kind and attribution', () => {
    const r = resolveItem(
      make('full-screen-text', {
        params: { kind: 'quote', team: 'wku' },
        text: { text: 'We play for each other.', attribution: 'Head coach' },
      }),
      env,
    );
    expect(r.graphic?.data).toMatchObject({ kind: 'quote', attribution: 'Head coach' });
    expect(r.layer).toBe('full');
  });
});

describe('warnings for missing optional data', () => {
  it('a team with no color or logo is a warning that names the team', () => {
    const bare = structuredClone(season);
    bare.teams['liberty']!.colors = { primary: null, secondary: null };
    bare.teams['liberty']!.logos = { primary: null, onDark: null, onLight: null };
    const r = resolveItem(make('final-score'), { ...env, season: bare });
    expect(r.status).toBe('warning');
    expect(r.reasons.map((x) => x.text)).toEqual(
      expect.arrayContaining(['Liberty has no logo', 'Liberty has no team colors']),
    );
  });
});

describe('player cards and head to head', () => {
  it('a player card for a player not in the data is blocked with the player named', () => {
    const r = resolveItem(
      make('player-card', { params: { player: { id: 'nobody' }, which: 'season', count: null } }),
      env,
    );
    expect(r.status).toBe('blocked');
    expect(r.reasons[0]!.text).toMatch(/nobody/);
  });

  it('a card for a known player with no season line says so as a warning or a block, never a crash', () => {
    const r = resolveItem(
      make('player-card', {
        params: { player: { id: 'wku-mbb-0012' }, which: 'season', count: null },
      }),
      env,
    );
    expect(['ready', 'warning', 'blocked']).toContain(r.status);
    expect(r.title).toContain('(season)');
  });

  it('with season lines for two players, a card and a head to head are drawn', () => {
    const line = (playerId: string, stats: Record<string, number>) => ({
      subject: { kind: 'player' as const, id: playerId },
      sport: 'mbb' as const,
      scope: 'season' as const,
      gameId: null,
      stats,
      prov: { source: 'fixture', fetchedAt: '2027-02-12T10:00:00Z' },
    });
    const withStats: RundownEnv = {
      ...env,
      snapshot: {
        ...snapshot,
        stats: [
          ...snapshot.stats.filter((l) => l.scope !== 'season'),
          line('wku-mbb-0012', { ppg: 18.4, rpg: 6.2 }),
          line('liberty-mbb-0003', { ppg: 20.1, rpg: 4.0 }),
        ],
      },
    };
    const card = resolveItem(
      make('player-card', {
        params: { player: { id: 'wku-mbb-0012' }, which: 'season', count: null },
      }),
      withStats,
    );
    expect(card.graphic).not.toBeNull();
    expect(card.title).toBe('Marcus Hale (season)');
    const duel = resolveItem(
      make('head-to-head', {
        params: {
          left: { player: { id: 'wku-mbb-0012' }, which: 'season' },
          right: { player: { id: 'liberty-mbb-0003' }, which: 'season' },
          count: null,
        },
      }),
      withStats,
    );
    expect(duel.graphic).not.toBeNull();
    expect(duel.title).toBe('Marcus Hale vs Sam Teller');
    // A season on one side and a game on the other cannot be compared, and the sentence says so.
    const mixed = resolveItem(
      make('head-to-head', {
        params: {
          left: { player: { id: 'wku-mbb-0012' }, which: 'season' },
          right: { player: { id: 'liberty-mbb-0003' }, which: 'last' },
          count: null,
        },
      }),
      withStats,
    );
    expect(mixed.status).toBe('blocked');
  });
});

describe('the summary', () => {
  it('counts each status', () => {
    const items = [make('final-score'), make('lower-third-name'), make('lower-third-name')];
    const counts = summarize(items.map((i) => resolveItem(i, env)));
    expect(counts).toEqual({ ready: 1, warning: 0, blocked: 2 });
  });
});

describe('the rundown editor', () => {
  async function setup() {
    const store = await openStore({
      backend: memoryBackend(),
      machine: { id: 'pc', name: 'PC' },
      now: () => new Date('2026-12-07T12:00:00Z'),
    });
    let k = 0;
    const editor = createEditor(store, {
      newId: () => `e${++k}`,
      now: () => new Date('2026-12-07T12:00:00Z'),
    });
    const a = newItem('a', 'corner-bug', null);
    const b = newItem('b', 'lower-third-name', null, {}, { name: 'B' });
    const c = newItem('c', 'lower-third-name', null, {}, { name: 'C' });
    editor.create('Friday', [a, b, c]);
    return { store, editor };
  }
  const ids = (e: { items(): RundownItem[] }) => e.items().map((i) => i.id);

  it('creates a rundown and makes it the active one', async () => {
    const { editor, store } = await setup();
    expect(editor.activeId()).toBe(store.get().rundowns[0]!.id);
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
  });

  it('adds after an item, or at the end', async () => {
    const { editor } = await setup();
    editor.add(newItem('d', 'corner-bug', null), 'a');
    editor.add(newItem('e', 'corner-bug', null));
    expect(ids(editor)).toEqual(['a', 'd', 'b', 'c', 'e']);
  });

  it('duplicates with a change in one undo step, leaving the original as it was', async () => {
    const { editor } = await setup();
    const copy = editor.duplicate('b', { text: { name: 'Next' } })!;
    expect(editor.items().find((i) => i.id === copy)!.text['name']).toBe('Next');
    expect(editor.items().find((i) => i.id === 'b')!.text['name']).toBe('B');
    editor.undo();
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
  });

  it('duplicates right after the original with a new id and its own copy of the text', async () => {
    const { editor } = await setup();
    const copy = editor.duplicate('b')!;
    expect(ids(editor)).toEqual(['a', 'b', copy, 'c']);
    editor.update(copy, { text: { name: 'changed' } });
    expect(editor.items().find((i) => i.id === 'b')!.text['name']).toBe('B');
    expect(editor.duplicate('nope')).toBeNull();
  });

  it('moves, clamping the target, and ignores a move to the same place', async () => {
    const { editor } = await setup();
    expect(editor.move('a', 2)).toBe(true);
    expect(ids(editor)).toEqual(['b', 'c', 'a']);
    expect(editor.move('a', 99)).toBe(false);
    expect(editor.move('b', -5)).toBe(false);
    expect(editor.move('c', 0)).toBe(true);
    expect(ids(editor)).toEqual(['c', 'b', 'a']);
  });

  it('delete can be undone, step by step, until the history is empty', async () => {
    const { editor } = await setup();
    editor.remove('b');
    editor.remove('a');
    expect(ids(editor)).toEqual(['c']);
    expect(editor.undoLabel()).toBe('delete');
    expect(editor.undo()).toBe('delete');
    expect(ids(editor)).toEqual(['a', 'c']);
    editor.undo();
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
    expect(editor.undo()).toBeNull();
    expect(editor.undoLabel()).toBeNull();
  });

  it('redo puts back what undo took away, and any new edit ends the redo history', async () => {
    const { editor } = await setup();
    expect(editor.redo()).toBeNull();
    editor.remove('b');
    editor.remove('a');
    editor.undo();
    editor.undo();
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
    expect(editor.redoLabel()).toBe('delete');
    expect(editor.redo()).toBe('delete');
    expect(ids(editor)).toEqual(['a', 'c']);
    // An edit made after an undo starts a new future.
    editor.undo();
    editor.remove('c');
    expect(editor.redo()).toBeNull();
    expect(editor.redoLabel()).toBeNull();
    // And what was redone can be undone again.
    expect(ids(editor)).toEqual(['a', 'b']);
    editor.undo();
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
  });

  it('an undo puts a changed item back as it was', async () => {
    const { editor } = await setup();
    editor.update('b', { text: { name: 'Different' }, hidden: ['title'] });
    expect(editor.items()[1]!.text['name']).toBe('Different');
    editor.undo();
    expect(editor.items()[1]!.text['name']).toBe('B');
  });

  it('edits are saved to the state, and an item that does not parse is kept but not listed', async () => {
    const { editor, store } = await setup();
    store.update((d) => {
      d.rundowns[0]!.items.push({ id: 'broken' });
    });
    expect(ids(editor)).toEqual(['a', 'b', 'c']);
    expect(editor.unreadable()).toBe(1);
    editor.remove('a');
    expect(store.get().rundowns[0]!.items).toHaveLength(3);
    await store.settled();
    expect(store.status().error).toBeNull();
  });

  it('makes an item another kind of graphic in place, and one undo puts it back', async () => {
    const { editor } = await setup();
    const before = editor.items().map((i) => i.template);
    expect(editor.retemplate('b', { template: 'corner-bug', sport: null, params: {} })).toBe(true);
    expect(editor.items().map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(editor.items()[1]!.template).toBe('corner-bug');
    // What was typed stays; what was hidden does not.
    expect(editor.items()[1]!.text['name']).toBe('B');
    expect(editor.undoLabel()).toBe('change graphic');
    editor.undo();
    expect(editor.items().map((i) => i.template)).toEqual(before);
  });

  it('with no active rundown, edits do nothing', async () => {
    const store = await openStore({ backend: memoryBackend(), machine: { id: 'p', name: 'P' } });
    const editor = createEditor(store, { newId: () => 'x' });
    expect(editor.items()).toEqual([]);
    expect(editor.remove('a')).toBe(false);
    expect(editor.undo()).toBeNull();
    expect(RundownItem.safeParse({}).success).toBe(false);
  });
});

describe('the show template', () => {
  const template = ShowTemplate.parse(showTemplateJson);

  it('seeds a rundown for the sports that have games, in order', () => {
    let k = 0;
    const seeded = seedRundown(template, env, () => `s${++k}`);
    const kinds = seeded.items.map((i) => i.template);
    expect(kinds[0]).toBe('corner-bug');
    expect(kinds).toContain('final-score');
    expect(kinds).toContain('standings');
    expect(kinds.at(-1)).toBe('lower-third-name');
    // Every sport-bound item carries the sport.
    for (const item of seeded.items.filter((i) => KINDS[i.template]!.needsSport))
      expect(item.sport).toBe('mbb');
  });

  it('with Blanks on, each graphic is followed by a Blank, and the corner bug is not', () => {
    const plain = seedRundown(template, env, id).items.map((i) => i.template);
    const kinds = seedRundown(template, env, id, { blanks: true }).items.map((i) => i.template);
    expect(kinds).toEqual(plain.flatMap((t) => (t === 'corner-bug' ? [t] : [t, 'blank'])));
    expect(plain).not.toContain('blank');
  });

  it('leaves out what cannot be built this week and says why', () => {
    const noGames: RundownEnv = { ...env, snapshot: { ...snapshot, games: {} } };
    const seeded = seedRundown(template, noGames, id);
    expect(seeded.items.map((i) => i.template)).toEqual(['corner-bug', 'lower-third-name']);
    expect(seeded.left.length).toBeGreaterThan(0);
    expect(seeded.left[0]!.reason).toBe('No sport has games this week.');
  });

  it('a seeded rundown re-resolves against a different week’s snapshot', () => {
    const seeded = seedRundown(template, env, id);
    const later: RundownEnv = { ...env, snapshot: { ...snapshot, games: {} } };
    const before = seeded.items.map((i) => resolveItem(i, env).status);
    const after = seeded.items.map((i) => resolveItem(i, later).status);
    expect(before).not.toEqual(after);
    expect(after).toContain('blocked');
  });

  it('names an unknown template instead of throwing', () => {
    const seeded = seedRundown({ ...template, entries: [{ template: 'bogus' }] }, env, id);
    expect(seeded.left).toEqual([
      { template: 'bogus', sport: null, reason: 'There is no such template.' },
    ]);
  });
});

describe('a Blank item', () => {
  it('resolves as ready, draws nothing, and says it is a blank', () => {
    const r = resolveItem(newBlank('b'), env);
    expect(r.status).toBe('ready');
    expect(r.blank).toBe(true);
    expect(r.graphic).toBeNull();
    expect(r.layer).toBeNull();
    expect(r.title).toBe('Blank');
    expect(summarize([r]).blocked).toBe(0);
  });

  it('is added after a new graphic in the same undo step', async () => {
    const store = await openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });
    const editor = createEditor(store, { newId: id });
    editor.create('Test');
    const a = make('final-score');
    editor.add(a, null, { blankId: 'blank-a' });
    expect(editor.items().map((i) => i.template)).toEqual(['final-score', 'blank']);
    expect(editor.items()[1]!.id).toBe('blank-a');
    editor.undo();
    expect(editor.items()).toEqual([]);
  });

  it('can be turned off, and is on for a PC that never chose', async () => {
    const store = await openStore({ backend: memoryBackend(), machine: { id: 'pc', name: 'PC' } });
    const editor = createEditor(store, { newId: id });
    expect(editor.blankAfterNew()).toBe(true);
    editor.setBlankAfterNew(false);
    expect(editor.blankAfterNew()).toBe(false);
  });
});

describe('a motion choice on an item', () => {
  it('goes on the graphic when chosen and is left off when Auto', () => {
    const item = make('final-score');
    expect(resolveItem(item, env).graphic?.motion).toBeUndefined();
    expect(resolveItem({ ...item, motion: { enter: 'in-fade' } }, env).graphic?.motion).toEqual({
      enter: 'in-fade',
    });
    expect(resolveItem({ ...item, motion: {} }, env).graphic?.motion).toBeUndefined();
  });

  it('an old item with no motion field still reads, and Auto saves nothing', () => {
    const old = { ...make('final-score') } as Partial<RundownItem>;
    delete old.motion;
    expect(RundownItem.safeParse(old).success).toBe(true);
    expect(choose({}, 'enter', '')).toEqual({ motion: undefined });
  });

  it('keeps one side when the other goes back to Auto', () => {
    const both = { motion: { enter: 'in-fade', exit: 'out-fade' } };
    expect(choose(both, 'exit', '')).toEqual({ motion: { enter: 'in-fade' } });
    expect(choose({}, 'exit', 'out-close')).toEqual({ motion: { exit: 'out-close' } });
    expect(tidy({})).toBeUndefined();
  });

  it('the chip says Auto, what one side was set to, or Custom', () => {
    expect(chipText({})).toBe('Auto');
    expect(chipText({ motion: { enter: 'in-open' } })).toBe('In: Open from the middle');
    expect(chipText({ motion: { exit: 'out-close' } })).toBe('Out: Close to the middle');
    expect(chipText({ motion: { enter: 'in-open', exit: 'out-close' } })).toBe('Custom');
  });
});
