// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { Standings } from '@extra-point/schema';
import { prov, teams } from '../case-data.ts';
import { StandingsData } from './data.ts';
import { standingsFromTable } from './from-schema.ts';
import { standings } from './index.ts';

const row = (
  teamId: string,
  rank: number,
  overall: [number, number],
  conference: [number, number] | null = [0, 0],
  extra: { gamesBack?: number | null; points?: number | null } = {},
): Standings['rows'][number] => ({
  teamId,
  rank,
  overall: { wins: overall[0], losses: overall[1], ties: null },
  conference: conference ? { wins: conference[0], losses: conference[1], ties: null } : null,
  gamesBack: extra.gamesBack ?? null,
  points: extra.points ?? null,
});
const table = (sport: Standings['sport'], rows: Standings['rows']): Standings => ({
  sport,
  conference: 'Conference USA',
  asOf: prov.fetchedAt,
  rows,
  prov,
});
const from = (t: Standings, headline: string | null = null) =>
  standingsFromTable({
    standings: t,
    teams,
    homeTeamId: 'wku',
    sportLabel: "Men's basketball",
    headline,
  });

describe('standingsFromTable', () => {
  const base = table('mbb', [
    row('liberty', 1, [18, 3], [9, 0]),
    row('mtsu', 2, [12, 9], [6, 3]),
    row('wku', 2, [11, 10], [6, 3]),
    row('utep', 4, [10, 11], [4, 5]),
  ]);

  it('prints records, picks out the home team, and marks ties', () => {
    const data = StandingsData.parse(from(base));
    expect(data.rows.map((r) => r.rank)).toEqual(['1', 'T2', 'T2', '4']);
    expect(data.rows[0]).toMatchObject({ conference: '9-0', overall: '18-3', highlight: false });
    expect(data.rows.find((r) => r.highlight)?.team.name).toBe('Western Kentucky');
    expect(data.title).toBe('Conference USA');
    expect(data.extraLabel).toBeNull();
    expect(data.note).toBeNull();
  });

  it('adds a games back column for baseball, with a dash for the leader', () => {
    const data = from(
      table('baseball', [
        row('liberty', 1, [30, 10], [9, 0], { gamesBack: 0 }),
        row('wku', 2, [28, 12], [8, 1], { gamesBack: 2.5 }),
        row('mtsu', 3, [26, 14], [7, 2], { gamesBack: 4 }),
      ]),
    );
    expect(data.extraLabel).toBe('GB');
    expect(data.rows.map((r) => r.extra)).toEqual(['-', '2.5', '4']);
  });

  it('adds a points column for soccer, and none when no row has the number', () => {
    const withPoints = from(
      table('wsoccer', [
        row('wku', 1, [9, 4], [5, 1], { points: 28 }),
        row('liberty', 2, [8, 5], [4, 2], { points: 25 }),
      ]),
    );
    expect(withPoints.extraLabel).toBe('PTS');
    expect(withPoints.rows.map((r) => r.extra)).toEqual(['28', '25']);
    // Volleyball has points in the schema but ESPN gives none.
    const volleyball = from(
      table('volleyball', [row('wku', 1, [20, 3], null), row('liberty', 2, [18, 5], null)]),
    );
    expect(volleyball.extraLabel).toBeNull();
    expect(volleyball.rows.every((r) => r.extra === null)).toBe(true);
  });

  it('says so when the table is ordered by overall record', () => {
    const data = from(
      table('volleyball', [row('wku', 1, [20, 3], null), row('liberty', 2, [18, 5], null)]),
    );
    expect(data.note).toBe('Ordered by overall record');
    expect(data.rows.every((r) => r.conference === null)).toBe(true);
  });

  it('keeps 16 rows at most, and always the home team', () => {
    const ids = [
      'liberty',
      'mtsu',
      'utep',
      'latech',
      'shsu',
      'jsu',
      'nmsu',
      'ksu',
      'del',
      'fiu',
      'gw',
      'plain',
      'blend',
      'swap',
      'lime',
      'broken',
    ];
    const rows = [...ids.map((id, i) => row(id, i + 1, [20 - i, i])), row('wku', 20, [1, 19])];
    const data = from(table('mbb', rows));
    expect(data.rows).toHaveLength(16);
    expect(data.rows.at(-1)?.team.name).toBe('Western Kentucky');
    expect(data.rows.at(-1)?.highlight).toBe(true);
  });

  it('skips a team the season data does not have', () => {
    const data = from(table('mbb', [row('ghost', 1, [9, 1]), row('wku', 2, [8, 2])]));
    expect(data.rows.map((r) => r.team.name)).toEqual(['Western Kentucky']);
  });

  it("carries the producer's headline", () => {
    expect(from(base, '  Week 6  ').headline).toBe('Week 6');
  });
});

describe('the standings template', () => {
  const ctx = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const mount = (t: Standings, headline: string | null = null) => {
    const instance = standings.mount(StandingsData.parse(from(t, headline)), ctx);
    document.body.append(instance.element);
    return instance;
  };
  const count = (el: HTMLElement, selector: string) => el.querySelectorAll(selector).length;
  const ids = [
    'liberty',
    'mtsu',
    'utep',
    'latech',
    'shsu',
    'jsu',
    'nmsu',
    'ksu',
    'del',
    'fiu',
    'gw',
    'plain',
  ];
  const many = (n: number) =>
    table(
      'mbb',
      ids
        .slice(0, n - 1)
        .map((id, i) => row(id, i + 1, [10, i], [5, i]))
        .concat(row('wku', n, [3, 9], [1, 8])),
    );

  it('draws up to 6 rows in one pane and more in two', () => {
    const one = mount(many(6));
    expect(count(one.element, '.st-pane')).toBe(1);
    expect(count(one.element, '.st-row')).toBe(6);
    expect(one.element.hasAttribute('data-two')).toBe(false);
    const two = mount(many(9));
    expect(count(two.element, '.st-pane')).toBe(2);
    expect(count(two.element, '.st-row')).toBe(9);
    expect(two.element.hasAttribute('data-two')).toBe(true);
    // 10 rows are 5 to a pane; 13 are 7 and 6, which is where the rows tighten.
    expect(mount(many(10)).element.hasAttribute('data-dense')).toBe(false);
    expect(mount(many(13)).element.hasAttribute('data-dense')).toBe(true);
  });

  it('marks the home row, and draws the header columns the data has', () => {
    const el = mount(many(6)).element;
    expect(el.querySelectorAll('.st-row[data-home]')).toHaveLength(1);
    expect(el.querySelector('.st-hdr')?.textContent).toContain('CONF');
    expect(el.hasAttribute('data-extra')).toBe(false);
    expect(el.style.getPropertyValue('--st-cols')).toBe('2');
    const overall = mount(
      table('volleyball', [row('wku', 1, [20, 3], null), row('liberty', 2, [18, 5], null)]),
    ).element;
    expect(overall.querySelector('.st-hdr')?.textContent).not.toContain('CONF');
    expect(overall.hasAttribute('data-noconf')).toBe(true);
    expect(overall.style.getPropertyValue('--st-cols')).toBe('1');
    expect(overall.querySelector('[data-slot="note"]')?.textContent).toBe(
      'Ordered by overall record',
    );
  });

  it('puts the headline in the big title and the conference in the line under it', () => {
    const title = (el: HTMLElement) => el.querySelector('[data-slot="title"]')!.textContent;
    const sub = (el: HTMLElement) =>
      el.querySelector<HTMLElement>('[data-slot="subtitle"]')!.textContent;
    const none = mount(many(6)).element;
    expect(none.hasAttribute('data-headline')).toBe(false);
    expect(title(none)).toMatch(/ standings$/);
    const some = mount(many(6), 'Week 6 standings').element;
    expect(some.hasAttribute('data-headline')).toBe(true);
    expect(title(some)).toBe('Week 6 standings');
    expect(sub(some)).toMatch(/standings$/);
  });

  it('redraws in place when updated', () => {
    const instance = mount(many(6));
    instance.update(StandingsData.parse(from(many(10))));
    expect(count(instance.element, '.st-row')).toBe(10);
    expect(count(instance.element, '.st-pane')).toBe(2);
  });
});
