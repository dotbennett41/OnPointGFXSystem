import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, Snapshot, type Game } from '@extra-point/schema';
import type { EspnSport } from '../adapters/espn/endpoints.ts';
import { config, fakeClient, nowFor, scope } from '../shared/fake-espn.ts';
import { runSeason } from '../season/run.ts';
import { pickBoxScoreGames } from './gamestats.ts';
import { runWeekly } from './run.ts';

const prov = { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' };
const game = (
  id: string,
  date: string,
  home: string,
  away: string,
  status: Game['status'],
): Game => ({
  id,
  sport: 'mbb',
  date: `${date}T00:00:00.000Z`,
  homeTeamId: home,
  awayTeamId: away,
  status,
  score: status === 'final' ? { home: 70, away: 60 } : null,
  periods: null,
  venue: null,
  broadcast: null,
  conferenceGame: null,
  prov,
});

describe('which games get a box score', () => {
  const games = Object.fromEntries(
    [
      game('w1', '2026-11-10', 'wku', 'a', 'final'),
      game('w2', '2026-11-17', 'b', 'wku', 'final'),
      game('w3', '2026-11-24', 'wku', 'c', 'final'),
      game('w4', '2026-12-01', 'wku', 'd', 'final'),
      game('w5', '2026-12-09', 'wku', 'e', 'scheduled'),
      game('c1', '2026-12-02', 'x', 'y', 'final'),
      game('c2', '2026-11-30', 'x', 'z', 'final'),
      game('c3', '2026-12-03', 'z', 'q', 'in_progress'),
    ].map((g) => [g.id, g]),
  );
  const pick = (count: number, conference: string[]) =>
    pickBoxScoreGames({
      games,
      homeTeamId: 'wku',
      conferenceTeamIds: new Set(conference),
      count,
    });

  it("takes WKU's latest finals and each conference team's latest, newest first, each game once", () => {
    // WKU's last 3 finals (w4, w3, w2), plus the latest final for x (c1), y (c1 again), z (c2).
    expect(pick(3, ['wku', 'x', 'y', 'z'])).toEqual(['c1', 'w4', 'c2', 'w3', 'w2']);
  });

  it('skips games that are not final, and conference teams with none', () => {
    const picked = pick(1, ['wku', 'q', 'e']);
    expect(picked).toEqual(['w4']);
  });

  it('takes none when the count is 0', () => {
    expect(pick(0, ['x'])).toEqual([]);
  });
});

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'gamestats-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const setup = (sport: EspnSport) =>
  runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport,
    season: '2026-27',
    dataDir: dir,
    now: nowFor(sport),
  });
const pull = (sport: EspnSport, fake: Parameters<typeof fakeClient>[0] = {}) =>
  runWeekly({
    client: fakeClient(fake),
    scope,
    teamConfig: config,
    sports: [sport],
    dataDir: dir,
    now: nowFor(sport),
  });
const snapshot = async () => {
  const latest = Manifest.parse(JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')));
  return Snapshot.parse(JSON.parse(await readFile(path.join(dir, latest.snapshot), 'utf8')));
};

describe('game stats in the weekly pull, basketball', () => {
  beforeEach(async () => {
    await setup('mbb');
  });

  it("puts one game line per player who played in WKU's latest games and the conference's, tied to a game in the snapshot", async () => {
    const result = await pull('mbb');
    expect(result.status.ok).toBe(true);
    const snap = await snapshot();
    const lines = snap.stats.filter((s) => s.scope === 'game');
    expect(lines.length).toBeGreaterThan(20);
    for (const line of lines) {
      expect(line.gameId).not.toBeNull();
      expect(snap.games[line.gameId!], `game ${line.gameId}`).toBeDefined();
      expect(line.subject.kind).toBe('player');
    }
    // The recorded WKU player, in the recorded game.
    const erkins = lines.find((l) => l.subject.id === 'wku-mbb-5312342')!;
    expect(erkins.stats['pts']).toBe(8);
    // One line per player per game.
    const keys = lines.map((l) => `${l.subject.id}|${l.gameId}`);
    expect(new Set(keys).size).toBe(keys.length);
    // Season lines are untouched and still have their own keys.
    expect(snap.stats.some((s) => s.scope === 'season' && s.stats['ppg'] !== undefined)).toBe(true);
  });

  it('keeps the leader lists to season stats', async () => {
    await pull('mbb');
    const snap = await snapshot();
    const leaders = snap.leaders.filter((l) => l.sport === 'mbb');
    expect(leaders.length).toBeGreaterThan(0);
    const seasonOnly = new Set(
      snap.stats.filter((s) => s.scope === 'season').map((s) => s.subject.id),
    );
    for (const list of leaders) {
      for (const row of list.rows) expect(seasonOnly.has(row.subjectId)).toBe(true);
    }
  });

  it('makes guest players for opponents who are not on a loaded roster, in the snapshot, not the season data', async () => {
    await pull('mbb');
    const snap = await snapshot();
    const guests = Object.values(snap.guestPlayers);
    expect(guests.length).toBeGreaterThan(5);
    const season = JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8')) as {
      players: Record<string, unknown>;
    };
    for (const guest of guests) {
      expect(season.players[guest.id]).toBeUndefined();
      expect(guest.sport).toBe('mbb');
      expect(guest.headshot.cutout).toBeNull();
    }
    // Every game line is for a player we can name.
    const known = new Set([...Object.keys(season.players), ...Object.keys(snap.guestPlayers)]);
    for (const line of snap.stats.filter((s) => s.scope === 'game')) {
      expect(known.has(line.subject.id), line.subject.id).toBe(true);
    }
  });

  it("adds up: each side's points equal the final score, so there is no mismatch warning", async () => {
    const result = await pull('mbb');
    expect(result.report?.issues.filter((i) => i.code.startsWith('game_stats'))).toEqual([]);
    expect(result.report?.notes.join('\n')).toMatch(/game stats from \d+ of \d+ box scores/);
  });

  it('warns about the one game whose box score fails, and publishes the rest', async () => {
    const result = await pull('mbb', { failBoxScoreFor: ['401920762'] });
    expect(result.status.ok).toBe(true);
    const failed = result.report!.issues.filter((i) => i.code === 'game_stats_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]?.severity).toBe('warning');
    expect(failed[0]?.entity).toMatch(/^games\./);
    const snap = await snapshot();
    expect(snap.stats.filter((s) => s.scope === 'game').length).toBeGreaterThan(10);
  });

  it('warns for every game when ESPN has no box scores yet, and still publishes', async () => {
    const result = await pull('mbb', { emptyBoxScores: true });
    expect(result.status.ok).toBe(true);
    expect(
      result.report!.issues.filter((i) => i.code === 'game_stats_empty').length,
    ).toBeGreaterThanOrEqual(3);
    expect((await snapshot()).stats.some((s) => s.scope === 'game')).toBe(false);
  });

  it('warns when the points do not add up to the score', async () => {
    // WKU's recorded game has the real box score. Change the score ESPN gives for the game.
    const client = fakeClient();
    const real = client.getJson.bind(client);
    client.getJson = async (url) => {
      const page = (await real(url)) as {
        events?: { id: string; competitions: { competitors: { score?: string }[] }[] }[];
      };
      if (url.includes('/schedule') && page.events) {
        const event = page.events.find((e) => e.id === '401920762');
        const competitor = event?.competitions[0]?.competitors[0];
        if (competitor) competitor.score = '99';
      }
      return page;
    };
    const result = await runWeekly({
      client,
      scope,
      teamConfig: config,
      sports: ['mbb'],
      dataDir: dir,
      now: nowFor('mbb'),
    });
    const mismatch = result.report!.issues.filter((i) => i.code === 'game_stats_mismatch');
    expect(mismatch.length).toBeGreaterThanOrEqual(1);
    expect(mismatch[0]?.message).toContain("players' points add up to");
  });

  it('collects nothing when the sport is set to 0 games', async () => {
    const quiet = {
      ...scope,
      sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, gameStatsGames: 0 } },
    };
    const client = fakeClient();
    const result = await runWeekly({
      client,
      scope: quiet,
      teamConfig: config,
      sports: ['mbb'],
      dataDir: dir,
      now: nowFor('mbb'),
    });
    expect(result.status.ok).toBe(true);
    const snap = await snapshot();
    expect(snap.stats.some((s) => s.scope === 'game')).toBe(false);
    expect(snap.guestPlayers).toEqual({});
  });
});

describe('game stats in the weekly pull, football', () => {
  beforeEach(async () => {
    await setup('football');
  });

  it("reads the recorded game and keeps a quarterback's passing and rushing on one line", async () => {
    const result = await pull('football');
    expect(result.status.ok).toBe(true);
    const snap = await snapshot();
    const glenn = snap.stats.filter(
      (s) => s.scope === 'game' && s.subject.id === 'wku-football-4920158',
    );
    // One line per game he played in, WKU's last three.
    expect(glenn.map((l) => l.gameId).length).toBe(new Set(glenn.map((l) => l.gameId)).size);
    expect(glenn.length).toBeGreaterThanOrEqual(1);
    // The recorded game is the one with his real numbers.
    expect(glenn.find((l) => l.stats['passYds'] === 265)?.stats).toMatchObject({
      passCmpAtt: '25/34',
      passInt: 0,
      rushYds: 128,
    });
    expect(result.report!.issues.filter((i) => i.code.startsWith('game_stats'))).toEqual([]);
  });
});
