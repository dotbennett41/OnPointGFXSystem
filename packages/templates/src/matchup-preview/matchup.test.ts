// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot, type Leaders, type ResolveContext } from '@extra-point/schema';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import { prov } from '../case-data.ts';
import type { CardStatsConfig } from '../shared/stats.ts';
import { matchupCases } from './cases.ts';
import { MatchupData } from './data.ts';
import { matchupFromContext, teamLeader } from './from-schema.ts';
import { matchupPreview } from './index.ts';

const mbb = mbbConfig as unknown as CardStatsConfig;
const find = (id: string) => matchupCases.find((c) => c.id === id)!.data as MatchupData;

describe('matchupFromParts, through the cases', () => {
  it('shows the comparisons both teams have, in order', () => {
    const data = MatchupData.parse(find('full'));
    expect(data.rows.map((r) => r.label)).toEqual([
      'CONFERENCE',
      'ROAD / HOME',
      'STREAK',
      'PPG LEADER',
    ]);
    // The visitor's road record against the host's home record.
    expect(data.rows[1]).toEqual({ label: 'ROAD / HOME', away: '3-2', home: '5-1' });
    expect(data.rows[3]).toEqual({
      label: 'PPG LEADER',
      away: 'T. Boyd 21.4',
      home: 'J. Ellis 18.4',
    });
    expect(data.away.record).toBe('10-2');
    expect(data.date).toBe('Fri, Dec 11');
    expect(data.time).toMatch(/7:00 PM CT/);
    expect(data.venue).toBe('E.A. Diddle Arena');
    expect(data.tv).toBe('ESPN+');
  });

  it('drops a comparison either team lacks', () => {
    // MTSU has no streak and no leader, so those two are gone for both teams.
    const labels = find('one-team-lacks-a-streak-and-leader').rows.map((r) => r.label);
    expect(labels).toEqual(['CONFERENCE', 'ROAD / HOME']);
  });

  it('with no comparisons at all, is the teams, records, date and place', () => {
    expect(find('records-only').rows).toEqual([]);
    const none = find('no-records-at-all');
    expect(none.rows).toEqual([]);
    expect(none.away.record).toBeNull();
    expect(MatchupData.safeParse(none).success).toBe(true);
  });

  it('says TBA when the time is not set, and leaves out a missing venue and channel', () => {
    const data = find('time-not-set-no-venue-no-tv');
    expect(data).toMatchObject({ time: 'TBA', venue: null, tv: null });
  });

  it('never shows more than 4 rows', () => {
    for (const c of matchupCases)
      expect((c.data as MatchupData).rows.length).toBeLessThanOrEqual(4);
  });
});

describe('matchupFromContext', () => {
  const season = SeasonData.parse(seasonJson);
  const snapshot = Snapshot.parse(snapshotJson);
  const upcoming = Object.values(snapshot.games).find((g) => g.status === 'scheduled')!;
  const leaders: Leaders = {
    sport: 'mbb',
    scope: 'conference',
    category: 'ppg',
    rows: [
      { subjectId: 'liberty-mbb-0003', value: 20.1 },
      { subjectId: 'wku-mbb-0012', value: 18.4 },
    ],
    prov,
  };
  const ctx: ResolveContext = { season, snapshot: { ...snapshot, leaders: [leaders] } };
  const from = (gameId: string) =>
    matchupFromContext({
      ctx,
      gameId,
      config: mbb,
      sportLabel: "Men's basketball",
      timezone: 'America/Chicago',
    });

  it('builds a preview for a game that has not been played', () => {
    const data = from(upcoming.id);
    expect(MatchupData.safeParse(data).success).toBe(true);
    expect(data.away.team.name).toBe(season.teams[upcoming.awayTeamId]!.school);
    expect(data.home.team.name).toBe(season.teams[upcoming.homeTeamId]!.school);
  });

  it('refuses a game already played, or one that is not there', () => {
    const final = Object.values(snapshot.games).find((g) => g.status === 'final')!;
    expect(() => from(final.id)).toThrow(/not been played/);
    expect(() => from('nope')).toThrow(/not in the snapshot/);
  });

  it("finds a team's leader in the first leader list, from any scope", () => {
    expect(teamLeader(ctx, mbb, 'liberty', 'mbb')).toMatchObject({ stat: 'PPG', value: '20.1' });
    expect(teamLeader(ctx, mbb, 'mtsu', 'mbb')).toBeNull();
    expect(teamLeader(ctx, null, 'liberty', 'mbb')).toBeNull();
  });
});

describe('the matchup preview template', () => {
  const ctxMount = { panel: '#1f2328', backdrop: '#16191d', log: () => {} };
  const mount = (data: MatchupData) => {
    const instance = matchupPreview.mount(MatchupData.parse(data), ctxMount);
    document.body.append(instance.element);
    return instance;
  };
  const slot = (el: HTMLElement, name: string) =>
    el.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

  it('draws both teams, a row for each comparison, and the date line', () => {
    const el = mount(find('full')).element;
    expect(slot(el, 'away-name').textContent).toBe('Liberty');
    expect(slot(el, 'home-record').textContent).toBe('8-4');
    // Each team's pane has its own value for every comparison.
    expect(el.querySelectorAll('.mp-row')).toHaveLength(8);
    expect(slot(el, 'away-rows').querySelectorAll('.mp-row')).toHaveLength(4);
    expect(slot(el, 'date').textContent).toBe('Fri, Dec 11');
    expect(slot(el, 'time').textContent).toBe('7:00 PM CT');
    expect(slot(el, 'venue').textContent).toBe('E.A. Diddle Arena');
    expect(slot(el, 'tv').textContent).toBe('ESPN+');
  });

  it('draws no rows and no record when there are none, and does not draw a blank record', () => {
    const el = mount(find('no-records-at-all')).element;
    expect(slot(el, 'away-rows').hidden).toBe(true);
    expect(slot(el, 'home-rows').hidden).toBe(true);
    expect(slot(el, 'away-record').hidden).toBe(true);
  });

  it('draws a headline band only with a headline, and updates in place', () => {
    const instance = mount(find('full'));
    expect(slot(instance.element, 'headline-band').hidden).toBe(true);
    instance.update(MatchupData.parse(find('road-game-with-headline')));
    expect(slot(instance.element, 'headline-band').hidden).toBe(false);
    expect(slot(instance.element, 'away-name').textContent).toBe('Western Kentucky');
    expect(instance.element.hasAttribute('data-headline')).toBe(true);
  });
});
