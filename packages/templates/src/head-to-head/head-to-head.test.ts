// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot, type ResolveContext, type StatLine } from '@extra-point/schema';
import footballConfig from '../../../../config/stats/football.json' with { type: 'json' };
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { prov, teams } from '../case-data.ts';
import { gameLine, player, seasonOf } from '../player-card/cases.ts';
import type { PickedStats } from '../player-card/from-schema.ts';
import type { CardStatsConfig } from '../shared/stats.ts';
import { HeadToHeadData } from './data.ts';
import { headToHeadFromContext, headToHeadFromParts } from './from-schema.ts';
import { headToHead } from './index.ts';
import { headToHeadCases } from './cases.ts';

const mbb = mbbConfig as unknown as CardStatsConfig;
const football = footballConfig as unknown as CardStatsConfig;

const a = player();
const b = player({ id: 'liberty-mbb-0003', teamId: 'liberty', displayName: 'Terrence Boyd' });
const pick = (p: typeof a, stats: StatLine['stats']) => ({
  player: p,
  team: teams[p.teamId]!,
  ...seasonOf(p, stats),
});
const rows = (left: StatLine['stats'], right: StatLine['stats'], count?: number) =>
  headToHeadFromParts({
    left: pick(a, left),
    right: pick(b, right),
    config: mbb,
    count,
    timezone: 'America/Chicago',
  }).rows;

describe('which value is better', () => {
  it('the higher value wins, a tie is lit on neither', () => {
    expect(rows({ ppg: 18, rpg: 5, apg: 4 }, { ppg: 15, rpg: 8, apg: 4 })).toEqual([
      { label: 'PPG', left: '18.0', right: '15.0', better: 'left' },
      { label: 'RPG', left: '5.0', right: '8.0', better: 'right' },
      { label: 'APG', left: '4.0', right: '4.0', better: null },
    ]);
  });

  it('for turnovers the lower value wins', () => {
    const turnovers = headToHeadFromParts({
      left: pick(a, { topg: 2.1 }),
      right: pick(b, { topg: 3.4 }),
      config: { ...mbb, cards: { all: { season: ['topg'], game: [] } } },
      timezone: 'America/Chicago',
    }).rows;
    expect(turnovers).toEqual([{ label: 'TOPG', left: '2.1', right: '3.4', better: 'left' }]);
  });

  it('made-attempted text is shown but cannot be compared', () => {
    const data = headToHeadFromParts({
      left: { player: a, team: teams['wku']!, ...gameLine(a, { pts: 20, fg: '9-16' }, 'liberty') },
      right: {
        player: b,
        team: teams['liberty']!,
        ...gameLine(b, { pts: 12, fg: '4-14' }, 'wku', false),
      },
      config: mbb,
      timezone: 'America/Chicago',
    });
    expect(data.rows).toEqual([
      { label: 'PTS', left: '20', right: '12', better: 'left' },
      { label: 'FG', left: '9-16', right: '4-14', better: null },
    ]);
    expect(data.left.caption).toBe('vs. Liberty, W 78-71');
    expect(data.right.caption).toBe('at Western Kentucky, L 66-71');
  });
});

describe('what is shown', () => {
  it("only stats both have, in the left player's priority order, up to the count", () => {
    const left = { ppg: 18, rpg: 5, apg: 4, fgPct: 40, tpPct: 30 };
    const right = { ppg: 15, apg: 4, tpPct: 35, fgPct: null };
    expect(rows(left, right).map((r) => r.label)).toEqual(['PPG', 'APG', '3P%']);
    expect(rows(left, left, 2).map((r) => r.label)).toEqual(['PPG', 'RPG']);
    expect(rows(left, left, 99).length).toBeLessThanOrEqual(6);
  });

  it('different football positions share only what both have', () => {
    const qb = player({ id: 'q', sport: 'football', position: 'QB' });
    const rb = player({ id: 'r', sport: 'football', position: 'RB' });
    const data = headToHeadFromParts({
      left: pick(qb, { passYds: 2000, rushYds: 200, rushTd: 4 }),
      right: pick(rb, { rushAtt: 100, rushYds: 700, rushTd: 7, rec: 10, recYds: 90 }),
      config: football,
      timezone: 'America/Chicago',
    });
    expect(data.rows.map((r) => r.label)).toEqual(['RUSH YDS', 'RUSH TD']);
  });
});

describe('a pairing that cannot be built', () => {
  const build =
    (l: PickedStats, r: PickedStats, config = mbb) =>
    () =>
      headToHeadFromParts({ left: l, right: r, config, timezone: 'America/Chicago' });

  it('different sports', () => {
    const qb = player({ id: 'q', sport: 'football', position: 'QB' });
    expect(build(pick(a, { ppg: 1 }), pick(qb, { passYds: 1 }))).toThrow(/different sports/);
  });

  it('a season against a game', () => {
    const left = pick(a, { ppg: 1 });
    const right = { player: b, team: teams['liberty']!, ...gameLine(b, { pts: 1 }, 'wku', false) };
    expect(build(left, right)).toThrow(/season with a season/);
  });

  it('a player with no stats', () => {
    const left = { player: a, team: teams['wku']!, scope: 'season' as const, line: null };
    expect(build(left, pick(b, { ppg: 1 }))).toThrow(/Jordan Ellis has no stats this season/);
    const sat = { player: b, team: teams['liberty']!, ...gameLine(b, null, 'wku', false) };
    const played = { player: a, team: teams['wku']!, ...gameLine(a, { pts: 5 }, 'liberty') };
    expect(build(played, sat)).toThrow(/Terrence Boyd has no stats for that game/);
  });

  it('no stats in common, so it never reaches the schema', () => {
    const qb = player({ id: 'q', sport: 'football', position: 'QB' });
    const wr = player({ id: 'w', sport: 'football', position: 'WR' });
    expect(build(pick(qb, { passYds: 1 }), pick(wr, { rec: 1 }), football)).toThrow(/in common/);
    expect(
      HeadToHeadData.safeParse({ ...(headToHeadCases[0]!.data as object), rows: [] }).success,
    ).toBe(false);
  });

  it('the control app is told there are no stats for a sport that has none', () => {
    const ctx = { season: {}, snapshot: {} } as unknown as ResolveContext;
    expect(() =>
      headToHeadFromContext({
        ctx,
        left: { playerId: 'a', which: 'season' },
        right: { playerId: 'b', which: 'season' },
        config: null,
        timezone: 'America/Chicago',
      }),
    ).toThrow(/no stats for this sport/);
  });
});

describe('headToHeadFromContext', () => {
  const season = SeasonData.parse(seasonJson);
  const snapshot = Snapshot.parse(snapshotJson);
  const withLines = (playerId: string, stats: StatLine['stats']): StatLine => ({
    subject: { kind: 'player', id: playerId },
    sport: 'mbb',
    scope: 'season',
    gameId: null,
    stats,
    prov,
  });
  const ctx: ResolveContext = {
    season,
    snapshot: {
      ...snapshot,
      stats: [
        ...snapshot.stats.filter((l) => l.scope !== 'season'),
        withLines('wku-mbb-0012', { ppg: 18.4, rpg: 6.2 }),
        withLines('liberty-mbb-0003', { ppg: 20.1, rpg: 4.0 }),
      ],
    },
  };

  it('compares two players from the snapshot, either team', () => {
    const data = headToHeadFromContext({
      ctx,
      left: { playerId: 'wku-mbb-0012', which: 'season' },
      right: { playerId: 'liberty-mbb-0003', which: 'season' },
      config: mbb,
      sportLabel: "Men's basketball",
      timezone: 'America/Chicago',
    });
    expect(data.rows).toEqual([
      { label: 'PPG', left: '18.4', right: '20.1', better: 'right' },
      { label: 'RPG', left: '6.2', right: '4.0', better: 'left' },
    ]);
    expect(data.sportLabel).toBe("Men's basketball");
  });

  it('names a player who is not there', () => {
    expect(() =>
      headToHeadFromContext({
        ctx,
        left: { playerId: 'wku-mbb-0012', which: 'season' },
        right: { playerId: 'nobody', which: 'season' },
        config: mbb,
        timezone: 'America/Chicago',
      }),
    ).toThrow(/nobody/);
  });
});

describe('the head to head template', () => {
  const ctxMount = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const find = (id: string) => headToHeadCases.find((c) => c.id === id)!.data as HeadToHeadData;
  const mount = (data: HeadToHeadData) => {
    const instance = headToHead.mount(HeadToHeadData.parse(data), ctxMount);
    document.body.append(instance.element);
    return instance;
  };
  const slot = (el: HTMLElement, name: string) =>
    el.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

  it('draws both players and a row for each shared stat', () => {
    const el = mount(find('basketball-season')).element;
    // A small first name over a large surname, and the title says who is against whom.
    expect(slot(el, 'left-name').textContent).toBe('Ellis');
    expect(slot(el, 'right-name').textContent).toBe('Boyd');
    expect(slot(el, 'title').textContent).toBe('Ellis vs Boyd');
    expect(el.querySelectorAll('.h2h-row')).toHaveLength(6);
    expect(el.dataset['rows']).toBe('6');
    expect(slot(el, 'left-first').textContent).toBe('Jordan · G');
  });

  it('lights the better value only, and nothing on a tie', () => {
    const el = mount(find('basketball-season')).element;
    const first = el.querySelector('.h2h-row')!;
    expect(first.children[0]!.hasAttribute('data-better')).toBe(true);
    expect(first.children[2]!.hasAttribute('data-better')).toBe(false);
    // APG is a tie in the case data: neither is lit as better, and both stay bright.
    const tie = [...el.querySelectorAll('.h2h-row')].find(
      (r) => r.children[1]!.textContent === 'APG',
    )!;
    expect(tie.querySelector('[data-better]')).toBeNull();
    expect(tie.querySelectorAll('[data-tie]')).toHaveLength(2);
  });

  it('draws fewer rows when there are fewer, and updates in place', () => {
    const instance = mount(find('four-rows'));
    expect(instance.element.querySelectorAll('.h2h-row')).toHaveLength(4);
    instance.update(HeadToHeadData.parse(find('one-row')));
    expect(instance.element.querySelectorAll('.h2h-row')).toHaveLength(1);
    expect(instance.element.dataset['rows']).toBe('1');
  });

  it('a side with no cutout shows the jersey number', () => {
    const el = mount(find('no-headshots')).element;
    expect(slot(el, 'left-photo').dataset['photo']).toBe('none');
    expect(slot(el, 'right-photo').dataset['photo']).toBe('none');
  });
});
