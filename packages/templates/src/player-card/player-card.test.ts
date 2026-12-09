// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot, type ResolveContext, type StatLine } from '@extra-point/schema';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { prov } from '../case-data.ts';
import type { CardStatsConfig } from '../shared/stats.ts';
import { PlayerCardData } from './data.ts';
import { playerCardFromContext, playerCardFromParts } from './from-schema.ts';
import { playerCard } from './index.ts';
import { playerCardCases } from './cases.ts';

const mbb = mbbConfig as unknown as CardStatsConfig;
const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const GAME = 'mbb-2027-02-07-wku-lib';
const line = (playerId: string, scope: 'season' | 'game', stats: StatLine['stats']): StatLine => ({
  subject: { kind: 'player', id: playerId },
  sport: 'mbb',
  scope,
  gameId: scope === 'game' ? GAME : null,
  stats,
  prov,
});
const ctx: ResolveContext = {
  season,
  snapshot: {
    ...snapshot,
    stats: [
      ...snapshot.stats.filter((l) => !(l.subject.id === 'wku-mbb-0012' && l.scope === 'season')),
      line('wku-mbb-0012', 'season', { ppg: 18.4, rpg: 6.2, apg: 4.1, fgPct: 47.3 }),
      line('wku-mbb-0012', 'game', { pts: 22, reb: 5, ast: 3, fg: '8-15' }),
    ],
  },
};
const from = (playerId: string, which: string, count?: number) =>
  playerCardFromContext({ ctx, playerId, which, config: mbb, count, timezone: 'America/Chicago' });

describe('playerCardFromContext', () => {
  it('a season card shows the season line', () => {
    const data = PlayerCardData.parse(from('wku-mbb-0012', 'season'));
    expect(data.scope).toBe('season');
    expect(data.caption).toBe(`${season.players['wku-mbb-0012']!.season} season`);
    expect(data.detail).toBeNull();
    expect(data.stats.map((s) => s.value)).toEqual(['18.4', '6.2', '4.1', '47.3%']);
    expect(data.note).toBeNull();
  });

  it('"last" shows the most recent game, named, with the date', () => {
    const data = from('wku-mbb-0012', 'last');
    expect(data.scope).toBe('game');
    expect(data.caption).toMatch(/^(vs\.|at) Liberty, [WLT] \d+-\d+$/);
    expect(data.detail).toMatch(/Feb 7|Feb 6/);
    expect(data.stats).toEqual([
      { label: 'PTS', value: '22' },
      { label: 'REB', value: '5' },
      { label: 'AST', value: '3' },
      { label: 'FG', value: '8-15' },
    ]);
  });

  it('a game id works, and the same game reads from the other side for an opponent', () => {
    const mine = from('wku-mbb-0012', GAME);
    expect(mine.caption).toBe(from('wku-mbb-0012', 'last').caption);
    const sat = from('wku-mbb-0024', 'last');
    expect(sat.stats).toEqual([]);
    expect(sat.note).toBe('Did not play in this game');
  });

  it('says so for a player with no season line, instead of showing another scope', () => {
    const none = from('wku-mbb-0024', 'season');
    expect(none.stats).toEqual([]);
    expect(none.note).toBe('No stats yet this season');
  });

  it('honors the count, from 1 to 6', () => {
    expect(from('wku-mbb-0012', 'season', 2).stats).toHaveLength(2);
    expect(from('wku-mbb-0012', 'season', 0).stats).toHaveLength(1);
    expect(from('wku-mbb-0012', 'season', 99).stats.length).toBeLessThanOrEqual(6);
  });

  it('throws a clear error for an unknown player, or a game with no box score', () => {
    expect(() => from('nobody', 'season')).toThrow(/nobody/);
    expect(() => from('wku-mbb-0012', 'no-such-game')).toThrow(/no box score/);
  });
});

describe('the notes', () => {
  const note = (id: string) =>
    (playerCardCases.find((c) => c.id === id)!.data as PlayerCardData).note;
  it('say why there are no stats', () => {
    expect(note('sat-out-the-game')).toBe('Did not play in this game');
    expect(note('no-season-line')).toBe('No stats yet this season');
    expect(note('position-with-no-stats')).toBe('Stats are not tracked for this position');
    expect(note('sport-without-stats')).toBe('No stats for this sport yet');
    expect(note('basketball-season')).toBeNull();
  });

  it('a game card without its game is a mistake', () => {
    const base = playerCardCases[0]!.data as PlayerCardData;
    expect(() =>
      playerCardFromParts({
        player: { ...season.players['wku-mbb-0012']! },
        team: season.teams['wku']!,
        config: mbb,
        scope: 'game',
        line: null,
        timezone: 'America/Chicago',
      }),
    ).toThrow(/needs the game/);
    expect(base.scope).toBe('season');
  });
});

describe('the player card template', () => {
  const ctxMount = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const mount = (data: PlayerCardData) => {
    const instance = playerCard.mount(PlayerCardData.parse(data), ctxMount);
    document.body.append(instance.element);
    return instance;
  };
  const slot = (el: HTMLElement, name: string) =>
    el.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;
  const find = (id: string) => playerCardCases.find((c) => c.id === id)!.data as PlayerCardData;

  it('draws a tile for each stat, and the caption, name and meta line', () => {
    const el = mount(find('basketball-last-game-win')).element;
    expect(el.querySelectorAll('.pc-stat')).toHaveLength(4);
    expect(el.dataset['stats']).toBe('4');
    // A small first name over a large surname, class and position on the tab, the number on the photo.
    expect(slot(el, 'first').textContent).toBe('Jordan');
    expect(slot(el, 'name').textContent).toBe('Ellis');
    expect(slot(el, 'meta').textContent).toBe('Sr · G');
    expect(slot(el, 'photo-number').textContent).toBe('12');
    expect(slot(el, 'sub').textContent).toContain('vs. Liberty, W 78-71');
    expect(slot(el, 'note').hidden).toBe(true);
  });

  it('draws a plain line and no tiles when there are no stats', () => {
    const el = mount(find('sat-out-the-game')).element;
    expect(el.querySelectorAll('.pc-stat')).toHaveLength(0);
    expect(slot(el, 'stats').hidden).toBe(true);
    expect(slot(el, 'note').hidden).toBe(false);
    expect(slot(el, 'note').textContent).toBe('Did not play in this game');
  });

  it('with no cutout, shows the jersey number over the team color', () => {
    const el = mount(find('opponent-no-headshot')).element;
    expect(slot(el, 'photo').dataset['photo']).toBe('none');
    expect(slot(el, 'photo-number').textContent).toBe('3');
  });

  it('leaves out the position and class when there are none, and the whole line when all are missing', () => {
    expect(slot(mount(find('no-headshot-no-number')).element, 'meta').hidden).toBe(true);
  });

  it('redraws in place when updated from a season to a game', () => {
    const instance = mount(find('basketball-season'));
    instance.update(PlayerCardData.parse(find('basketball-last-game-win')));
    expect(slot(instance.element, 'sub').textContent).toContain('vs. Liberty, W 78-71');
    expect(instance.element.dataset['scope']).toBe('game');
  });
});
