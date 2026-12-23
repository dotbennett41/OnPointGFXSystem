import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  type Player,
  type StatLine,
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
  playerFor,
  playerGames,
  playerGameStats,
  playerSeasonStats,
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

describe("a player's game stats", () => {
  const line = (playerId: string, gameId: string, pts: number): StatLine => ({
    subject: { kind: 'player', id: playerId },
    sport: 'mbb',
    scope: 'game',
    gameId,
    stats: { pts },
    prov: { source: 'espn', fetchedAt: '2027-02-12T10:04:12Z' },
  });
  const guest: Player = {
    ...Object.values(season.players)[0]!,
    id: 'liberty-mbb-9999',
    teamId: 'liberty',
    displayName: 'Guest Player',
  };
  // WKU played Liberty on the 7th, and Liberty played MTSU on the 9th. Box scores for both.
  const withBox: ResolveContext = {
    season,
    snapshot: {
      ...snapshot,
      guestPlayers: { [guest.id]: guest },
      stats: [
        ...snapshot.stats,
        line('wku-mbb-0012', 'mbb-2027-02-07-wku-lib', 22),
        line('wku-mbb-0000', 'mbb-2027-02-07-wku-lib', 4),
        line('liberty-mbb-9999', 'mbb-2027-02-07-wku-lib', 15),
        line('liberty-mbb-9999', 'mbb-2027-02-09-lib-mtsu', 18),
      ],
    },
  };

  it('finds a player in the season data or among the guests', () => {
    expect(playerFor(withBox, 'wku-mbb-0012')?.id).toBe('wku-mbb-0012');
    expect(playerFor(withBox, 'liberty-mbb-9999')?.displayName).toBe('Guest Player');
    expect(playerFor(withBox, 'nobody')).toBeNull();
  });

  it('"last" is the team\'s most recent finished game with a box score', () => {
    const last = playerGameStats(withBox, 'liberty-mbb-9999', 'last');
    expect(last?.game.id).toBe('mbb-2027-02-09-lib-mtsu');
    expect(last?.line?.stats['pts']).toBe(18);
    // WKU's game on the 10th was postponed and the 14th is not played: neither counts.
    expect(playerGameStats(withBox, 'wku-mbb-0012', 'last')?.game.id).toBe(
      'mbb-2027-02-07-wku-lib',
    );
  });

  it('a specific game id works, for either team in it', () => {
    const got = playerGameStats(withBox, 'liberty-mbb-9999', 'mbb-2027-02-07-wku-lib');
    expect(got?.line?.stats['pts']).toBe(15);
    expect(
      playerGameStats(withBox, 'wku-mbb-0012', 'mbb-2027-02-07-wku-lib')?.line?.stats['pts'],
    ).toBe(22);
  });

  it('gives the game with no line for a player who did not play, instead of an older game', () => {
    // wku-mbb-0024 has no line, and the team's last game is the 7th.
    const sat = playerGameStats(withBox, 'wku-mbb-0024', 'last');
    expect(sat?.game.id).toBe('mbb-2027-02-07-wku-lib');
    expect(sat?.line).toBeNull();
  });

  it('is null for an unknown player, a game that is not theirs, or a game with no box score', () => {
    expect(playerGameStats(withBox, 'nobody', 'last')).toBeNull();
    expect(playerGameStats(withBox, 'wku-mbb-0012', 'mbb-2027-02-09-lib-mtsu')).toBeNull();
    expect(playerGameStats({ season, snapshot }, 'wku-mbb-0012', 'last')).toBeNull();
    expect(playerGameStats(withBox, 'wku-mbb-0012', 'no-such-game')).toBeNull();
  });

  it("lists a player's games newest first, for choosing one", () => {
    expect(playerGames(withBox, 'liberty-mbb-9999').map((g) => g.game.id)).toEqual([
      'mbb-2027-02-09-lib-mtsu',
      'mbb-2027-02-07-wku-lib',
    ]);
    expect(playerGames(withBox, 'nobody')).toEqual([]);
  });

  it('season stats are the season line, and a game line is never mistaken for it', () => {
    expect(playerSeasonStats(withBox, 'wku-mbb-0012')?.scope).toBe('season');
    expect(playerSeasonStats(withBox, 'liberty-mbb-9999')).toBeNull();
  });

  it('topPlayer falls back to season stats for a team outside the leader lists', () => {
    const base = snapshot.stats.find((l) => l.scope === 'season' && l.subject.kind === 'player')!;
    const someone = Object.values(season.players).find((p) => p.sport === 'mbb')!;
    const add = [
      { id: 'tulane-mbb-1', gp: 12, ppg: 20 },
      { id: 'tulane-mbb-2', gp: 10, ppg: 11 },
      // One big night is not a season.
      { id: 'tulane-mbb-3', gp: 1, ppg: 31 },
    ];
    const outside = {
      season: {
        ...season,
        players: {
          ...season.players,
          ...Object.fromEntries(add.map(({ id }) => [id, { ...someone, id, teamId: 'tulane' }])),
        },
      },
      snapshot: {
        ...snapshot,
        stats: [
          ...snapshot.stats,
          ...add.map(({ id, gp, ppg }) => ({
            ...base,
            sport: 'mbb' as const,
            subject: { kind: 'player' as const, id },
            stats: { gp, ppg },
          })),
        ],
      },
    };
    expect(topPlayer(outside, 'tulane', 'mbb', 'ppg')).toBe('tulane-mbb-1');
    expect(topPlayer(outside, 'tulane', 'mbb', 'rpg')).toBeNull();
    expect(topPlayer(outside, 'tulane', 'wbb', 'ppg')).toBeNull();
  });

  it('topPlayer works for an opponent too, and the resolver validates', () => {
    expect(topPlayer(ctx, 'liberty', 'mbb', 'ppg')).toBe('liberty-mbb-0003');
    const r = Resolver.parse({ name: 'playerGameStats', player: 'wku-mbb-0012', game: 'last' });
    expect(resolve(withBox, r)).toMatchObject({ game: { id: 'mbb-2027-02-07-wku-lib' } });
    expect(Resolver.safeParse({ name: 'playerGameStats', player: 'x' }).success).toBe(false);
  });
});
