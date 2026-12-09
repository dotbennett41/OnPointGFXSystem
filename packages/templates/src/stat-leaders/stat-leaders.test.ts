// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot, type Leaders, type ResolveContext } from '@extra-point/schema';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { prov, teams } from '../case-data.ts';
import { player } from '../player-card/cases.ts';
import type { CardStatsConfig, StatDef } from '../shared/stats.ts';
import { leadersCases } from './cases.ts';
import { LeadersData } from './data.ts';
import { leadersFromParts, leadersFromSnapshot } from './from-schema.ts';
import { statLeaders } from './index.ts';

const mbb = mbbConfig as unknown as CardStatsConfig;
const ppg = mbb.stats['ppg'] as StatDef;
const entry = (id: string, value: number) => ({
  player: player({ id, teamId: 'wku', displayName: id }),
  team: teams['wku']!,
  value,
});
const parts = (values: number[], extra: Partial<Parameters<typeof leadersFromParts>[0]> = {}) =>
  leadersFromParts({
    title: 'Points per game',
    stat: ppg,
    entries: values.map((v, i) => entry(`p${i}`, v)),
    ...extra,
  });

describe('leadersFromParts', () => {
  it('ranks in order and formats values', () => {
    const data = LeadersData.parse(parts([21.4, 18.4, 17.9]));
    expect(data.rows.map((r) => [r.rank, r.value])).toEqual([
      ['1', '21.4'],
      ['2', '18.4'],
      ['3', '17.9'],
    ]);
    expect(data.showTeam).toBe(false);
  });

  it('ties share a rank, marked T, and the next rank skips', () => {
    const data = parts([20, 18, 18, 15]);
    expect(data.rows.map((r) => r.rank)).toEqual(['1', 'T2', 'T2', '4']);
  });

  it('keeps 5 rows at most, and honors a smaller count', () => {
    expect(parts([9, 8, 7, 6, 5, 4, 3]).rows).toHaveLength(5);
    expect(parts([9, 8, 7, 6, 5], { count: 3 }).rows).toHaveLength(3);
    expect(parts([9, 8], { count: 0 }).rows).toHaveLength(1);
  });

  it('skips a value that cannot be printed, and refuses an empty list', () => {
    const entries = [entry('a', 9), { ...entry('b', 0), value: '' }, entry('c', 7)];
    expect(leadersFromParts({ title: 'x', stat: ppg, entries }).rows).toHaveLength(2);
    expect(() => parts([])).toThrow(/nobody/);
  });

  it('trims the headline', () => {
    expect(parts([5], { headline: '  Hot  ' }).headline).toBe('Hot');
  });
});

describe('leadersFromSnapshot', () => {
  const season = SeasonData.parse(seasonJson);
  const snapshot = Snapshot.parse(snapshotJson);
  const list = (scope: Leaders['scope'], rows: Leaders['rows']): Leaders => ({
    sport: 'mbb',
    scope,
    category: 'ppg',
    rows,
    prov,
  });
  const ctx: ResolveContext = {
    season,
    snapshot: {
      ...snapshot,
      leaders: [
        list('team', [
          { subjectId: 'wku-mbb-0012', value: 18.4 },
          { subjectId: 'ghost-player', value: 17 },
          { subjectId: 'wku-mbb-0024', value: 12.2 },
        ]),
        list('conference', [{ subjectId: 'liberty-mbb-0003', value: 20.1 }]),
      ],
    },
  };
  const from = (scope: 'team' | 'conference' | 'national', category = 'ppg') =>
    leadersFromSnapshot({
      ctx,
      sport: 'mbb',
      category,
      scope,
      config: mbb,
      sportLabel: "Men's basketball",
    });

  it('reads the list for the scope, skipping a player the data does not have', () => {
    const data = from('team');
    expect(data.title).toBe('Points per game');
    expect(data.rows.map((r) => r.value)).toEqual(['18.4', '12.2']);
    expect(data.showTeam).toBe(false);
    expect(data.subtitle).toBe(
      `${season.teams[season.meta.homeTeamId]!.school} · Men's basketball`,
    );
  });

  it('a conference list shows each school and names the conference', () => {
    const data = from('conference');
    expect(data.showTeam).toBe(true);
    expect(data.subtitle).toContain(season.teams[season.meta.homeTeamId]!.conference);
  });

  it('says what is missing', () => {
    expect(() => from('national')).toThrow(/no national leaders/);
    expect(() => from('team', 'nope')).toThrow(/no leader list "nope"/);
    expect(() =>
      leadersFromSnapshot({
        ctx,
        sport: 'mbb',
        category: 'ppg',
        scope: 'team',
        config: null,
        sportLabel: null,
      }),
    ).toThrow(/no leader list/);
  });
});

describe('the stat leaders template', () => {
  const ctxMount = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const find = (id: string) => leadersCases.find((c) => c.id === id)!.data as LeadersData;
  const mount = (data: LeadersData) => {
    const instance = statLeaders.mount(LeadersData.parse(data), ctxMount);
    document.body.append(instance.element);
    return instance;
  };

  it('draws a card for each leader, with the rank, name and value', () => {
    const el = mount(find('team-with-headshots')).element;
    expect(el.querySelectorAll('.sl-card')).toHaveLength(5);
    expect(el.querySelector('.sl-card .sl-tab')?.textContent).toBe('1');
    // A small first name over the surname, as in the player templates.
    expect(el.querySelector('.sl-first')?.textContent).toContain('Jordan');
    expect(el.querySelector('.sl-name')?.textContent).toBe('Ellis');
    expect(el.querySelector('.sl-pill')?.textContent).toBe('21.4');
    expect(el.querySelector<HTMLElement>('.sl-team')?.hidden).toBe(true);
    expect(el.style.getPropertyValue('--n')).toBe('5');
  });

  it('shows a headshot where there is one and the number over the logo where there is not', () => {
    const el = mount(find('conference-with-logos')).element;
    const fields = [...el.querySelectorAll<HTMLElement>('.sl-field')];
    expect(fields.length).toBeGreaterThan(1);
    const kinds = fields.map((f) => f.dataset['photo']);
    expect(kinds).toContain('none');
    expect(el.querySelector<HTMLElement>('.sl-team')?.hidden).toBe(false);
    expect(el.querySelector('.sl-team')?.textContent).toBe('Liberty');
  });

  it('puts the headline in the big title and the category in the line under it', () => {
    const none = mount(find('team-with-headshots'));
    const title = none.element.querySelector('[data-slot="title"]')!;
    expect(none.element.hasAttribute('data-headline')).toBe(false);
    expect(title.textContent).toBe(find('team-with-headshots').title);
    none.update(LeadersData.parse(find('headline')));
    const headline = find('headline');
    expect(none.element.hasAttribute('data-headline')).toBe(true);
    expect(title.textContent).toBe(headline.headline);
    expect(none.element.querySelector('[data-slot="subtitle"]')?.textContent).toContain(
      headline.title,
    );
    expect(none.element.querySelectorAll('.sl-card')).toHaveLength(5);
    none.update(LeadersData.parse(find('three-leaders')));
    expect(none.element.querySelectorAll('.sl-card')).toHaveLength(3);
    expect(none.element.style.getPropertyValue('--n')).toBe('3');
  });
});
