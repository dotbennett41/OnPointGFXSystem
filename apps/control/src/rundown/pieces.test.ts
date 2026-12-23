import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import { TEMPLATE_SLOTS } from '@extra-point/templates/src/slots.ts';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { RundownEnv } from './env.ts';
import { newItem, type RundownItem } from './item.ts';
import { KINDS } from './kinds.ts';
import { contextCrumbs, pieceMenu, type PieceEntry } from './pieces.ts';
import { resolveItem } from './resolve.ts';

const env: RundownEnv = {
  season: SeasonData.parse(seasonJson),
  snapshot: Snapshot.parse(snapshotJson),
  timezone: 'America/Chicago',
  assetUrl: (p) => `/data/${p}`,
  showLogo: '/logo.svg',
  sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
};
const make = (template: string, text: Record<string, string> = {}): RundownItem => {
  const kind = KINDS[template]!;
  const sport = kind.needsSport ? ('mbb' as const) : null;
  return newItem('x', template, sport, kind.defaults(env, sport), text);
};
const entry = (item: RundownItem, slot: string, id: string): PieceEntry => {
  const found = pieceMenu(item, slot, env)!.entries.find((e) => e.id === id);
  if (!found) throw new Error(`no ${id} in the ${slot} menu`);
  return found;
};
const apply = (item: RundownItem, patch: object): RundownItem => ({ ...item, ...patch });

describe('a menu for every piece of every template', () => {
  for (const [template, slots] of Object.entries(TEMPLATE_SLOTS)) {
    for (const slot of slots) {
      it(`${template} / ${slot.id} has something to offer, and every choice still draws`, () => {
        const item = make(template, { name: 'Pat Lee', topic: 'Tonight', text: 'Hello there' });
        const menu = pieceMenu(item, slot.id, env)!;
        expect(menu.title).toBe(slot.label);
        expect(menu.entries.length).toBeGreaterThan(0);
        for (const e of menu.entries) {
          if (e.type === 'choice') {
            expect(e.options.length).toBeGreaterThan(0);
            expect(e.options.map((o) => o.value)).toContain(e.current);
            // Picking each option leaves an item that parses (blocked is a message, not a crash).
            for (const o of e.options) {
              const next = apply(item, e.apply(o.value));
              expect(() => resolveItem(next, env)).not.toThrow();
              expect(KINDS[template]!.params.safeParse(next.params).success).toBe(true);
            }
          }
        }
      });
    }
  }

  it('has no menu for a piece the template does not have', () => {
    expect(pieceMenu(make('player-card'), 'left-player', env)).toBeNull();
    expect(pieceMenu(make('corner-bug'), 'nope', env)).toBeNull();
  });
});

describe('player pieces', () => {
  it('a Player card offers swap, where the stats come from, and a way to fix the photo', () => {
    const ids = pieceMenu(make('player-card'), 'player', env)!.entries.map((e) => e.id);
    expect(ids).toEqual(['swap', 'source', 'review', 'copy']);
  });

  it('each side of a Head to head swaps its own player', () => {
    const item = make('head-to-head');
    expect(entry(item, 'left-player', 'swap')).toMatchObject({ type: 'swap', side: 'left' });
    expect(entry(item, 'right-player', 'swap')).toMatchObject({ type: 'swap', side: 'right' });
  });

  it('the right player can be moved onto the left player’s team in one step', () => {
    const base = make('head-to-head');
    const item = apply(base, {
      params: {
        ...base.params,
        left: { player: { id: 'wku-mbb-0012' }, which: 'season' },
        right: { player: { id: 'liberty-mbb-0003' }, which: 'season' },
      },
    });
    const same = entry(item, 'right-player', 'same-team');
    if (same.type !== 'action') throw new Error('not an action');
    const next = apply(item, same.apply());
    expect((next.params['right'] as { player: unknown }).player).toEqual({ id: 'wku-mbb-0000' });
    // The left player does not offer it.
    expect(pieceMenu(item, 'left-player', env)!.entries.map((e) => e.id)).not.toContain(
      'same-team',
    );
  });

  it('changing where one side’s stats come from leaves the other side alone', () => {
    const item = make('head-to-head');
    const source = entry(item, 'stats', 'source-left');
    if (source.type !== 'choice') throw new Error('not a choice');
    const next = apply(item, source.apply('last'));
    expect((next.params['left'] as { which: string }).which).toBe('last');
    expect((next.params['right'] as { which: string }).which).toBe('season');
  });
});

describe('text, team, game, sport and row pieces', () => {
  it('text is edited in place and keeps the other typed fields', () => {
    const item = make('lower-third-name', { name: 'Pat Lee', title: 'Coach' });
    const e = entry(item, 'name', 'text-name');
    if (e.type !== 'text') throw new Error('not text');
    expect(e).toMatchObject({ value: 'Pat Lee', multiline: false });
    expect(e.softMax).toBeGreaterThan(5);
    expect(apply(item, e.apply('Sam Rivera')).text).toEqual({ name: 'Sam Rivera', title: 'Coach' });
  });

  it('a quote can be switched to a stat from the text piece', () => {
    const item = make('full-screen-text', { text: 'A line' });
    const style = entry(item, 'text', 'style');
    if (style.type !== 'choice') throw new Error('not a choice');
    expect(apply(item, style.apply('stat')).params['kind']).toBe('stat');
  });

  it('a team piece can pick a team or none', () => {
    const item = make('lower-third-topic', { topic: 'x' });
    const e = entry(item, 'team', 'team');
    if (e.type !== 'choice') throw new Error('not a choice');
    expect(apply(item, e.apply('liberty')).params['team']).toBe('liberty');
    expect(apply(item, e.apply('')).params['team']).toBeNull();
  });

  it('a game piece offers the home team’s last and next game and every game, and picks by id', () => {
    const item = make('final-score');
    const e = entry(item, 'game', 'game');
    if (e.type !== 'choice') throw new Error('not a choice');
    expect(e.options.slice(0, 2).map((o) => o.value)).toEqual(['last', 'next']);
    expect(e.current).toBe('last');
    const id = e.options[2]!.value;
    expect(apply(item, e.apply(id)).params['game']).toEqual({ id: id.slice(3) });
    // The same day the graphic shows. The stored UTC time is already February 7.
    const liberty = e.options.find((o) => o.value === 'id:mbb-2027-02-07-wku-lib');
    expect(liberty!.label).toMatch(/^Sat, Feb 6 · Liberty at Western Kentucky/);
  });

  it('a sport piece resets the choices that belong to the old sport', () => {
    const item = make('standings');
    const e = entry(item, 'table', 'sport');
    if (e.type !== 'choice') throw new Error('not a choice');
    expect(apply(item, e.apply('mbb')).sport).toBe('mbb');
  });

  it('rows: how many, which stat and who for leaders, and hide for the matchup comparison', () => {
    expect(pieceMenu(make('stat-leaders'), 'rows', env)!.entries.map((e) => e.id)).toEqual([
      'category',
      'scope',
      'count',
    ]);
    const count = entry(make('upcoming-schedule'), 'rows', 'count');
    if (count.type !== 'choice') throw new Error('not a choice');
    expect(apply(make('upcoming-schedule'), count.apply('3')).params['count']).toBe(3);
    expect(apply(make('upcoming-schedule'), count.apply('')).params['count']).toBeNull();
    const hide = entry(make('matchup-preview'), 'rows', 'hide-rows');
    if (hide.type !== 'action') throw new Error('not an action');
    expect(hide.label).toBe('Hide the comparison rows');
    const hidden = apply(make('matchup-preview'), hide.apply());
    expect(hidden.hidden).toEqual(['rows']);
    const again = entry(hidden, 'rows', 'hide-rows');
    if (again.type !== 'action') throw new Error('not an action');
    expect(again.label).toBe('Show the comparison rows');
    expect(apply(hidden, again.apply()).hidden).toEqual([]);
  });

  it('hiding the line score or detail draws the final without it', () => {
    const hide = entry(make('final-score'), 'line', 'hide-line');
    if (hide.type !== 'action') throw new Error('not an action');
    const item = apply(make('final-score'), hide.apply());
    const data = resolveItem(item, env).graphic!.data as Record<string, unknown>;
    expect(data['lineScore']).toBeNull();
  });
});

describe('the path bar', () => {
  const crumbIds = (item: RundownItem) => contextCrumbs(item, env, 'About').map((c) => c.id);

  it('says what each graphic is about, in the choices that fit it', () => {
    expect(crumbIds(make('player-card'))).toEqual(['stats-from', 'players']);
    expect(crumbIds(make('head-to-head'))).toEqual(['stats-from', 'players']);
    expect(crumbIds(make('final-score'))).toEqual(['game']);
    expect(crumbIds(make('standings'))).toEqual(['sport']);
    expect(crumbIds(make('upcoming-schedule'))).toEqual(['team']);
    expect(crumbIds(make('stat-leaders'))).toEqual(['stat', 'who']);
    // Text graphics have nothing to choose: the crumb just says what it is about.
    expect(crumbIds(make('corner-bug'))).toEqual(['about']);
  });

  it('one stats choice covers both players of a Head to head', () => {
    const item = make('head-to-head');
    const crumb = contextCrumbs(item, env, '').find((c) => c.id === 'stats-from')!;
    const next = apply(item, crumb.apply!('last'));
    expect((next.params['left'] as { which: string }).which).toBe('last');
    expect((next.params['right'] as { which: string }).which).toBe('last');
  });

  it('names the people, by surname, with the piece that opens their swap panel', () => {
    const people = contextCrumbs(make('head-to-head'), env, '').find(
      (c) => c.id === 'players',
    )!.people!;
    expect(people.map((p) => p.slotId)).toEqual(['left-player', 'right-player']);
    expect(people.every((p) => p.name.length > 0)).toBe(true);
  });

  it('a quote with no player can be given a sport’s background', () => {
    const item = make('full-screen-text', { text: 'A line' });
    expect((resolveItem(item, env).graphic!.data as { sport?: string }).sport).toBeUndefined();
    const choose = (i: typeof item, v: string) =>
      apply(
        i,
        (entry(i, 'text', 'background') as never as { apply: (v: string) => object }).apply(v),
      );
    const court = choose(item, 'mbb');
    expect(resolveItem(court, env).graphic!.data).toMatchObject({ sport: 'mbb' });
    expect(choose(court, '').sport).toBeNull();
  });

  describe('a quote can show a player in place of the logo', () => {
    const quote = () => make('full-screen-text', { text: 'We play for each other' });

    it('offers the team’s players only once a team is chosen', () => {
      const none = pieceMenu(quote(), 'team', env)!.entries.map((e) => e.id);
      expect(none).not.toContain('quote-player');
      const teamId = Object.values(env.season.players)[0]!.teamId;
      const withTeam = apply(quote(), { params: { ...quote().params, team: teamId } });
      expect(pieceMenu(withTeam, 'team', env)!.entries.map((e) => e.id)).toContain('quote-player');
    });

    it('draws the photo and the name, and another team clears the player', () => {
      const person = Object.values(env.season.players).find((p) => env.sports[p.sport])!;
      const withTeam = apply(quote(), { params: { ...quote().params, team: person.teamId } });
      const picked = apply(
        withTeam,
        (
          entry(withTeam, 'team', 'quote-player') as never as {
            apply: (v: string) => object;
          }
        ).apply(person.id),
      );
      const drawn = resolveItem(picked, env);
      expect(drawn.status).not.toBe('blocked');
      const data = drawn.graphic!.data as { player: { name: string } | null; attribution: string };
      expect(data.player?.name).toBe(person.displayName);
      expect(data.attribution).toBe(person.displayName);
      // The background follows the player's sport, so there is nothing to choose.
      expect(drawn.graphic!.data).toMatchObject({ sport: person.sport });
      expect(pieceMenu(picked, 'text', env)!.entries.map((e) => e.id)).not.toContain('background');
      const other = Object.keys(env.season.teams).find((t) => t !== person.teamId)!;
      const switched = apply(
        picked,
        (entry(picked, 'team', 'team') as never as { apply: (v: string) => object }).apply(other),
      );
      expect(switched.params['player']).toBeNull();
    });
  });
});
