import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  Manifest,
  Overrides,
  Report,
  RunStatus,
  Resolver,
  SeasonData,
  Snapshot,
  applyOverrides,
  countIssues,
  lastConferenceWeek,
  lastGame,
  nextGame,
  resolve,
  standingsFor,
  topPlayer,
  type ResolveContext,
} from './index.ts';

// Fixtures are hand-built test data, not real results.
const load = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/${name}`, import.meta.url), 'utf8'));

const season = SeasonData.parse(load('season-basic.json'));
const snapshot = Snapshot.parse(load('snapshot-basic.json'));
const ctx: ResolveContext = { snapshot, season };

describe('fixtures', () => {
  it('validate against the schema', () => {
    expect(Object.keys(season.teams)).toHaveLength(4);
    expect(Object.keys(snapshot.games)).toHaveLength(4);
  });

  it('keep the edge cases the templates must survive', () => {
    const longName = season.players['wku-mbb-0000'];
    expect(longName?.displayName).toHaveLength(24);
    expect(longName?.headshot.cutout).toBeNull();
    expect(snapshot.games['mbb-2027-02-10-wku-lat']?.score).toBeNull();
    expect(snapshot.games['mbb-2027-02-09-lib-mtsu']?.score?.home).toBeGreaterThan(99);
  });

  it('reject a wrong schema version', () => {
    const bad = { ...(load('snapshot-basic.json') as object), meta: { schemaVersion: 2 } };
    expect(Snapshot.safeParse(bad).success).toBe(false);
  });

  it('reject an empty string where the data is missing', () => {
    const raw = structuredClone(load('season-basic.json')) as {
      players: Record<string, { hometown: string | null }>;
    };
    const player = raw.players['wku-mbb-0024'];
    if (!player) throw new Error('fixture changed');
    player.hometown = '';
    expect(SeasonData.safeParse(raw).success).toBe(false);
  });
});

describe('resolvers', () => {
  it('lastGame skips postponed games', () => {
    expect(lastGame(ctx, 'wku', 'mbb')?.id).toBe('mbb-2027-02-07-wku-lib');
  });

  it('nextGame returns the next scheduled game', () => {
    expect(nextGame(ctx, 'wku', 'mbb')?.id).toBe('mbb-2027-02-14-mtsu-wku');
  });

  it('lastConferenceWeek returns final conference games from the past seven days', () => {
    const ids = lastConferenceWeek(ctx, 'mbb').map((g) => g.id);
    expect(ids).toEqual(['mbb-2027-02-07-wku-lib', 'mbb-2027-02-09-lib-mtsu']);
  });

  it("standings picks the home team's conference table", () => {
    expect(standingsFor(ctx, 'mbb')?.conference).toBe('Conference USA');
    expect(standingsFor(ctx, 'volleyball')).toBeNull();
  });

  it('topPlayer finds the team leader in a category', () => {
    expect(topPlayer(ctx, 'wku', 'mbb', 'ppg')).toBe('wku-mbb-0012');
    expect(topPlayer(ctx, 'mtsu', 'mbb', 'ppg')).toBeNull();
  });

  it('resolve dispatches by name and the Resolver schema validates input', () => {
    const r = Resolver.parse({ name: 'lastGame', team: 'wku', sport: 'mbb' });
    expect(resolve(ctx, r)).toMatchObject({ id: 'mbb-2027-02-07-wku-lib' });
    expect(Resolver.safeParse({ name: 'lastGame', team: 'wku' }).success).toBe(false);
  });
});

describe('overrides', () => {
  const overrides = Overrides.parse({
    version: 1,
    entries: [
      {
        path: 'players.wku-mbb-0012.displayName',
        value: 'Marc Hale',
        scope: 'permanent',
        week: null,
      },
      {
        path: 'players.wku-mbb-0024.hometown',
        value: 'Lagos, Nigeria',
        scope: 'week',
        week: '2027-W06',
      },
      {
        path: 'players.wku-mbb-0000.hometown',
        value: 'Elsewhere',
        scope: 'week',
        week: '2027-W07',
      },
      { path: 'players.nobody.displayName', value: 'x', scope: 'permanent', week: null },
      { path: '__proto__.polluted', value: true, scope: 'permanent', week: null },
    ],
  });

  it('applies permanent and this-week overrides, and leaves other weeks alone', () => {
    const { result } = applyOverrides(season, overrides, '2027-W06');
    expect(result.players['wku-mbb-0012']?.displayName).toBe('Marc Hale');
    expect(result.players['wku-mbb-0024']?.hometown).toBe('Lagos, Nigeria');
    expect(result.players['wku-mbb-0000']?.hometown).toBe('Bowling Green, KY');
  });

  it('never changes the input, and reports paths it could not apply', () => {
    const { skipped } = applyOverrides(season, overrides, '2027-W06');
    expect(season.players['wku-mbb-0012']?.displayName).toBe('Marcus Hale');
    expect(skipped).toEqual(['players.nobody.displayName', '__proto__.polluted']);
    expect(({} as Record<string, unknown>)['polluted']).toBeUndefined();
  });
});

describe('report, manifest and run status', () => {
  const report = {
    kind: 'weekly',
    generatedAt: '2026-12-05T15:00:00.000Z',
    week: '2026-W49',
    season: '2026-27',
    issues: [
      { severity: 'error', code: 'a', message: 'bad', sport: 'mbb', entity: null },
      { severity: 'warning', code: 'b', message: 'meh', sport: null, entity: 'teams.wku' },
      { severity: 'warning', code: 'c', message: 'meh', sport: null, entity: null },
    ],
    notes: [],
  };
  it('parses a report and counts its issues', () => {
    const parsed = Report.parse(report);
    expect(countIssues(parsed.issues)).toEqual({ errors: 1, warnings: 2 });
  });
  it('rejects an empty message, because missing is explicit', () => {
    expect(() =>
      Report.parse({ ...report, issues: [{ ...report.issues[0], message: '' }] }),
    ).toThrow();
  });
  it('parses a manifest and a run status', () => {
    expect(
      Manifest.parse({
        schemaVersion: 1,
        generatedAt: report.generatedAt,
        week: '2026-W49',
        snapshot: 'snapshots/a.json',
        report: 'snapshots/a.report.json',
        seasonData: 'season/2026-27.json',
        errors: 0,
        warnings: 2,
      }).week,
    ).toBe('2026-W49');
    expect(
      RunStatus.parse({
        ranAt: report.generatedAt,
        ok: false,
        week: null,
        errors: 1,
        warnings: 0,
        message: 'ESPN down',
      }).ok,
    ).toBe(false);
  });
});

describe('guestPlayers on the snapshot', () => {
  it('reads as empty in a snapshot written before the field existed', () => {
    const old = { ...(load('snapshot-basic.json') as Record<string, unknown>) };
    delete old['guestPlayers'];
    expect(Snapshot.parse(old).guestPlayers).toEqual({});
  });

  it('keeps a player from a box score, and rejects one that is not a valid player', () => {
    const base = load('snapshot-basic.json') as Record<string, unknown>;
    const player = Object.values(SeasonData.parse(load('season-basic.json')).players)[0]!;
    const guest = { ...player, id: 'belmont-mbb-5241333', teamId: 'belmont' };
    const withGuest = { ...base, guestPlayers: { [guest.id]: guest } };
    expect(Snapshot.parse(withGuest).guestPlayers[guest.id]?.teamId).toBe('belmont');
    expect(Snapshot.safeParse({ ...base, guestPlayers: { x: { id: 'x' } } }).success).toBe(false);
  });
});
