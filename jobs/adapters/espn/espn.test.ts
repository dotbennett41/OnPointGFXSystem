import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Game, TeamRecord } from '@extra-point/schema';
import { createClient } from '../shared/http.ts';
import { AdapterError, collect } from './collect.ts';
import { scheduleUrl, scoreboardUrl, teamUrl } from './endpoints.ts';
import { mapEvent, mapRecord, mapStatus, type MapContext } from './map.ts';
import { EspnEventList, EspnTeamResponse, type EspnEvent } from './types.ts';

// Recorded responses, never the live site. See fixtures/espn/README.md.
const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/espn/${name}`, import.meta.url), 'utf8'));

const schedule = EspnEventList.parse(fixture('mbb-schedule-98.json'));
const scoreboard = EspnEventList.parse(fixture('mbb-scoreboard-20261204-g11.json'));
const wkuTeam = EspnTeamResponse.parse(fixture('mbb-team-98.json'));
const FETCHED_AT = '2026-12-05T14:35:00.000Z';

// A test crosswalk: every team in the recorded data, with our own ids made from the school name.
function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
const crosswalk: Record<string, string> = { '98': 'wku' };
for (const event of [...schedule.events, ...scoreboard.events]) {
  for (const c of event.competitions[0]?.competitors ?? []) {
    crosswalk[c.team.id] ??= slug(c.team.location ?? c.team.displayName);
  }
}
const ctx: MapContext = { sport: 'mbb', crosswalk, groupOf: {}, fetchedAt: FETCHED_AT };

function mapGame(event: EspnEvent, overrides: Partial<MapContext> = {}): Game {
  const result = mapEvent(event, { ...ctx, ...overrides });
  if (result.kind !== 'game') throw new Error('expected a game');
  return result.game;
}

// A copy of an event with its status changed, to test cases the recording does not contain.
function withStatus(event: EspnEvent, name: string, state: string): EspnEvent {
  const copy = structuredClone(event);
  const competition = copy.competitions[0];
  if (!competition) throw new Error('no competition');
  competition.status.type = { name, state, completed: state === 'post' };
  return copy;
}

const firstFinal = () =>
  schedule.events.find((e) => e.competitions[0]?.status.type.completed) as EspnEvent;
const firstScheduled = () =>
  schedule.events.find((e) => !e.competitions[0]?.status.type.completed) as EspnEvent;

describe('mapStatus', () => {
  it('maps ESPN states to ours, with postponed and canceled taking priority', () => {
    expect(mapStatus({ name: 'STATUS_FINAL', state: 'post' })).toBe('final');
    expect(mapStatus({ name: 'STATUS_SCHEDULED', state: 'pre' })).toBe('scheduled');
    expect(mapStatus({ name: 'STATUS_IN_PROGRESS', state: 'in' })).toBe('in_progress');
    expect(mapStatus({ name: 'STATUS_POSTPONED', state: 'post' })).toBe('postponed');
    expect(mapStatus({ name: 'STATUS_CANCELED', state: 'post' })).toBe('canceled');
  });
});

describe('mapEvent and the start time', () => {
  it('leaves timeTbd off when ESPN has set the time, as in every recorded game', () => {
    expect(mapGame(firstScheduled())).not.toHaveProperty('timeTbd');
    expect(mapGame(firstFinal())).not.toHaveProperty('timeTbd');
  });

  it('marks a game whose time ESPN has not set', () => {
    const copy = structuredClone(firstScheduled());
    copy.competitions[0]!.timeValid = false;
    expect(mapGame(copy).timeTbd).toBe(true);
  });
});

describe('mapEvent on the recorded schedule', () => {
  it('maps every event to a valid game with a unique id', () => {
    const games = schedule.events.map((e) => mapGame(e));
    expect(games).toHaveLength(32);
    for (const game of games) expect(Game.safeParse(game).success).toBe(true);
    expect(new Set(games.map((g) => g.id)).size).toBe(32);
    expect(games.filter((g) => g.status === 'final')).toHaveLength(9);
    expect(games.filter((g) => g.status === 'scheduled')).toHaveLength(23);
  });

  it('reads a final game: scores, venue, broadcast, and an Eastern date in the id', () => {
    const game = mapGame(firstFinal());
    expect(game.status).toBe('final');
    expect(game.score).toEqual({ home: 83, away: 58 });
    expect(game.venue).toBe('E.A. Diddle Arena');
    expect(game.broadcast).toBe('ESPN+');
    expect(game.periods).toBeNull();
    // Tipped at 00:30 UTC on Nov 3, which is the evening of Nov 2 in Eastern time.
    expect(game.date).toBe('2026-11-03T00:30:00.000Z');
    expect(game.id).toBe('mbb-2026-11-02-wku-morehead-state');
  });

  it('gives a scheduled game no score', () => {
    const game = mapGame(firstScheduled());
    expect(game.status).toBe('scheduled');
    expect(game.score).toBeNull();
  });

  it('shows postponed and canceled games as such, even if ESPN still lists a score', () => {
    expect(mapGame(withStatus(firstFinal(), 'STATUS_POSTPONED', 'post')).score).toBeNull();
    const canceled = mapGame(withStatus(firstFinal(), 'STATUS_CANCELED', 'post'));
    expect(canceled.status).toBe('canceled');
    expect(canceled.score).toBeNull();
  });

  it('leaves conferenceGame null when it cannot be known, and derives it from conference groups', () => {
    expect(mapGame(firstFinal()).conferenceGame).toBeNull();
    const event = firstFinal();
    const other = Object.entries(crosswalk).find(([, id]) => id === 'morehead-state')?.[1];
    expect(other).toBe('morehead-state');
    expect(mapGame(event, { groupOf: { wku: '11', 'morehead-state': '11' } }).conferenceGame).toBe(
      true,
    );
    expect(mapGame(event, { groupOf: { wku: '11', 'morehead-state': '7' } }).conferenceGame).toBe(
      false,
    );
  });

  it('reports teams missing from the crosswalk instead of guessing', () => {
    const { '98': _wku, ...withoutWku } = crosswalk;
    void _wku;
    const result = mapEvent(firstFinal(), { ...ctx, crosswalk: withoutWku });
    expect(result).toEqual({
      kind: 'unmapped',
      teams: [{ espnId: '98', name: 'Western Kentucky Hilltoppers' }],
    });
  });
});

describe('mapEvent on the recorded scoreboard', () => {
  it('reads string scores, line scores and the conference flag', () => {
    const game = mapGame(scoreboard.events[0] as EspnEvent);
    expect(game.status).toBe('final');
    expect(game.score).toEqual({ home: 79, away: 71 });
    expect(game.periods).toEqual([
      { home: 40, away: 36 },
      { home: 39, away: 35 },
    ]);
    expect(game.conferenceGame).toBe(false);
  });
});

describe('mapRecord', () => {
  it('reads overall record, streak and the conference, home and road splits', () => {
    const record = mapRecord(wkuTeam, 'wku', 'mbb', FETCHED_AT, false);
    expect(record).not.toBeNull();
    expect(TeamRecord.safeParse(record).success).toBe(true);
    expect(record?.overall).toEqual({ wins: 6, losses: 3, ties: null });
    expect(record?.streak).toBe('W1');
    expect(record?.conference).toEqual({ wins: 0, losses: 0, ties: null });
    expect(record?.home).toEqual({ wins: 4, losses: 0, ties: null });
    expect(record?.away).toEqual({ wins: 0, losses: 3, ties: null });
  });

  it('leaves a split null when ESPN does not give it', () => {
    const page = structuredClone(fixture('mbb-team-98.json')) as {
      team: { record: { items: { stats: { name: string }[] }[] } };
    };
    const item = page.team.record.items[0];
    if (!item) throw new Error('no record item');
    item.stats = item.stats.filter((s) => !s.name.startsWith('conference'));
    const record = mapRecord(EspnTeamResponse.parse(page), 'wku', 'mbb', FETCHED_AT, false);
    expect(record?.conference).toBeNull();
    expect(record?.home).not.toBeNull();
  });

  it('includes ties only for sports that have them', () => {
    expect(mapRecord(wkuTeam, 'wku', 'mbb', FETCHED_AT, true)?.overall.ties).toBe(0);
  });

  it('returns null when the team has no record', () => {
    const empty = EspnTeamResponse.parse({ team: { id: '1', displayName: 'X' } });
    expect(mapRecord(empty, 'x', 'mbb', FETCHED_AT, false)).toBeNull();
  });
});

// A client that answers from the recorded files and 404s everything else.
function fixtureClient(overrides: Record<string, () => Response> = {}) {
  const files: Record<string, string> = {
    [teamUrl('mbb', '98')]: 'mbb-team-98.json',
    [teamUrl('mbb', '242')]: 'mbb-team-242.json',
    [teamUrl('mbb', '2534')]: 'mbb-team-2534.json',
    [scheduleUrl('mbb', '98')]: 'mbb-schedule-98.json',
    [scoreboardUrl('mbb', '20261204', '11')]: 'mbb-scoreboard-20261204-g11.json',
  };
  const fetchImpl: typeof fetch = async (input) => {
    const url = String(input);
    const override = overrides[url];
    if (override) return override();
    const file = files[url];
    if (!file) return new Response('not found', { status: 404 });
    return new Response(
      readFileSync(new URL(`../../../fixtures/espn/${file}`, import.meta.url), 'utf8'),
    );
  };
  return createClient({
    userAgent: 'test',
    fetchImpl,
    sleep: async () => {},
    minIntervalMs: 0,
    cacheDir: null,
  });
}

const baseOptions = {
  sport: 'mbb',
  homeEspnId: '98',
  crosswalk,
  conferenceGroupId: '11',
  scoreboardDates: ['20261204'],
  fetchedAt: FETCHED_AT,
} as const;

describe('collect', () => {
  it('merges the schedule and the scoreboard, and the scoreboard adds line scores', async () => {
    const result = await collect(fixtureClient(), baseOptions);
    expect(Object.keys(result.games)).toHaveLength(33);
    const riceGame = Object.values(result.games).find((g) => g.homeTeamId === 'rice');
    expect(riceGame?.periods).toHaveLength(2);
    expect(result.unmapped).toEqual([]);
  });

  it('collects records for the teams it could read and warns about the rest', async () => {
    const result = await collect(fixtureClient(), baseOptions);
    expect(result.records.map((r) => r.teamId).sort()).toEqual(['rice', 'sam-houston', 'wku']);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.some((w) => w.includes('failed'))).toBe(true);
  });

  it('leaves out games with unmapped teams and reports them', async () => {
    const { '98': _w, ...withoutWku } = crosswalk;
    void _w;
    const result = await collect(fixtureClient(), { ...baseOptions, crosswalk: withoutWku });
    expect(Object.keys(result.games)).toHaveLength(1);
    expect(result.unmapped.some((t) => t.espnId === '98')).toBe(true);
  });

  it('counts, but does not warn about, scoreboard games outside the crosswalk', async () => {
    const small = { '98': 'wku' };
    const result = await collect(fixtureClient(), { ...baseOptions, crosswalk: small });
    expect(result.outOfScope).toBeGreaterThan(0);
    // The unmapped list holds only teams from WKU's own schedule.
    const scheduled = new Set(
      schedule.events.flatMap((e) => (e.competitions[0]?.competitors ?? []).map((c) => c.team.id)),
    );
    expect(result.unmapped.every((t) => scheduled.has(t.espnId))).toBe(true);
  });

  it('keeps going when a scoreboard day fails', async () => {
    const client = fixtureClient({
      [scoreboardUrl('mbb', '20261204', '11')]: () => new Response('', { status: 404 }),
    });
    const result = await collect(client, baseOptions);
    expect(Object.keys(result.games)).toHaveLength(32);
    expect(result.warnings.some((w) => w.startsWith('Scoreboard 20261204 failed'))).toBe(true);
  });

  it('throws when the home schedule fails, so the job can report the source as down', async () => {
    const client = fixtureClient({
      [scheduleUrl('mbb', '98')]: () => new Response('', { status: 404 }),
    });
    await expect(collect(client, baseOptions)).rejects.toThrow('HTTP 404');
  });

  it('fails loudly, naming the endpoint, when ESPN changes the response shape', async () => {
    const client = fixtureClient({
      [scheduleUrl('mbb', '98')]: () => new Response(JSON.stringify({ games: [] })),
    });
    const error = await collect(client, baseOptions).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AdapterError);
    expect((error as AdapterError).endpoint).toBe(scheduleUrl('mbb', '98'));
    expect((error as Error).message).toContain('response shape changed');
  });
});
