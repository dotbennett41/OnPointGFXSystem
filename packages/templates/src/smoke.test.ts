import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import mbbConfig from '../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { CardStatsConfig } from './shared/stats.ts';
import { buildSmokeCases, type SmokeCase } from './smoke.ts';

const season = SeasonData.parse(seasonJson);
const snapshot = Snapshot.parse(snapshotJson);
const build = (sports: Array<{ sport: 'mbb' | 'football' | 'volleyball'; config: boolean }>) =>
  buildSmokeCases({
    season,
    snapshot,
    sports: sports.map((s) => ({
      sport: s.sport,
      label: s.sport,
      config: s.config ? (mbbConfig as unknown as CardStatsConfig) : null,
    })),
    timezone: 'America/Chicago',
    assetUrl: (p) => `/data/${p}`,
    showLogo: '/logo.svg',
  });
const byId = (cases: SmokeCase[], id: string) => cases.find((c) => c.id === id);

describe('buildSmokeCases', () => {
  const cases = build([{ sport: 'mbb', config: true }]);

  it('always draws the manual-text templates, with no sport', () => {
    for (const id of ['lower-third-name', 'lower-third-topic', 'corner-bug', 'full-screen-text']) {
      expect(byId(cases, id)).toMatchObject({ kind: 'render', sport: null });
    }
  });

  it('draws what the snapshot has, for each sport', () => {
    expect(byId(cases, 'final-score-mbb')?.kind).toBe('render');
    expect(byId(cases, 'standings-mbb')?.kind).toBe('render');
  });

  it('never fails on a snapshot that is merely thin, and says why it skipped', () => {
    expect(cases.filter((c) => c.kind === 'fail')).toEqual([]);
    for (const c of cases) if (c.kind === 'skip') expect(c.reason.length).toBeGreaterThan(5);
    // The fixture has no box-score guests, so that card is skipped out loud.
    expect(byId(cases, 'player-card-mbb-guest')).toMatchObject({ kind: 'skip' });
  });

  it('says so when a sport has no games, and when it has no player stats', () => {
    const more = build([
      { sport: 'football', config: false },
      { sport: 'volleyball', config: false },
    ]);
    expect(byId(more, 'no-games-football')).toMatchObject({ kind: 'skip', template: '(all)' });
    expect(byId(more, 'no-games-volleyball')?.kind).toBe('skip');
  });

  it('gives every case a unique id, so pictures never overwrite each other', () => {
    const ids = cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
