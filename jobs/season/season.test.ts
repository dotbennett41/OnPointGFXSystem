import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SeasonData, type Team } from '@extra-point/schema';
import type { Client } from '../adapters/shared/http.ts';
import { rosterUrl, scheduleUrl, standingsUrl, teamUrl } from '../adapters/espn/endpoints.ts';
import { EspnTeamResponse } from '../adapters/espn/types.ts';
import type { Scope, TeamConfig } from '../shared/config.ts';
import { downloadAsset, loadManifest, saveManifest } from './assets.ts';
import { mapRoster } from './roster.ts';
import { runSeason, validateSeason } from './run.ts';
import { assignTeamId, buildTeam, pickLogos, slugify } from './teams.ts';

const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../fixtures/espn/${name}`, import.meta.url), 'utf8'));

const scope: Scope = {
  homeTeamId: 'wku',
  season: '2026-27',
  timezone: 'America/New_York',
  scoreboardDaysBack: 7,
  sports: {
    mbb: {
      label: "Men's basketball",
      homeEspnId: '98',
      conference: 'Conference USA',
      conferenceGroupId: '11',
      hasTies: false,
      pastGames: 8,
      upcomingGames: 8,
      statCategories: [],
    },
  },
};
const config: TeamConfig = { pins: { 'mbb:98': 'wku' }, names: {} };
const NOW = () => new Date('2026-12-05T15:00:00.000Z');

// A page for a team we did not record: the WKU page with the names and ids changed.
function syntheticTeam(id: string): unknown {
  const page = structuredClone(fixture('mbb-team-98.json')) as {
    team: Record<string, unknown> & { logos: { href: string }[] };
  };
  page.team['id'] = id;
  page.team['displayName'] = `School ${id} Mascot${id}`;
  page.team['location'] = `School ${id}`;
  page.team['name'] = `Mascot${id}`;
  page.team['abbreviation'] = `S${id}`;
  for (const logo of page.team.logos) logo.href = logo.href.replace('/98.png', `/${id}.png`);
  return page;
}

interface FakeOptions {
  failRosterFor?: string;
  roster?: unknown;
}

// Serves recorded ESPN responses by URL. Counts byte downloads so reruns can be checked.
function fakeClient(options: FakeOptions = {}): Client & { byteRequests: string[] } {
  const byteRequests: string[] = [];
  return {
    byteRequests,
    getBytes(url) {
      byteRequests.push(url);
      return Promise.resolve(new TextEncoder().encode(`image:${url}`));
    },
    getJson(url) {
      if (url === standingsUrl('mbb', '11'))
        return Promise.resolve(fixture('mbb-standings-g11.json'));
      if (url === scheduleUrl('mbb', '98')) return Promise.resolve(fixture('mbb-schedule-98.json'));
      if (url === rosterUrl('mbb', '98') && options.roster) return Promise.resolve(options.roster);
      if (url === rosterUrl('mbb', options.failRosterFor ?? '-')) {
        return Promise.reject(new Error('503 for roster'));
      }
      if (url.includes('/roster'))
        return Promise.resolve(options.roster ?? fixture('mbb-roster-98.json'));
      for (const known of ['98', '242', '2534']) {
        if (url === teamUrl('mbb', known))
          return Promise.resolve(fixture(`mbb-team-${known}.json`));
      }
      const id = /teams\/(\d+)/.exec(url)?.[1];
      if (id) return Promise.resolve(syntheticTeam(id));
      return Promise.reject(new Error(`unexpected url ${url}`));
    },
  };
}

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'season-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const run = (options: FakeOptions = {}, client = fakeClient(options)) =>
  runSeason({
    client,
    scope,
    teamConfig: config,
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    now: NOW,
  }).then((result) => ({ result, client }));

describe('runSeason', () => {
  it('builds teams, rosters and logos for WKU and the conference', async () => {
    const { result } = await run();
    const { data, report } = result;
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);

    const wku = data.teams['wku'];
    expect(wku?.school).toBe('Western Kentucky');
    expect(wku?.mascot).toBe('Hilltoppers');
    expect(wku?.conference).toBe('Conference USA');
    expect(wku?.sourceIds.mbb?.espn).toBe('98');
    expect(wku?.logos.primary).toBe('assets/logos/wku.png');
    await stat(path.join(dir, 'assets/logos/wku.png'));
    await stat(path.join(dir, 'assets/logos/wku-dark.png'));

    // Conference members are in, with a roster each.
    expect(data.teams['sam-houston']?.conference).toBe('Conference USA');
    const wkuPlayers = Object.values(data.players).filter((p) => p.teamId === 'wku');
    expect(wkuPlayers.length).toBeGreaterThan(5);
    expect(wkuPlayers[0]?.id).toMatch(/^wku-mbb-\d+$/);
    expect(data.meta.version).toBe('2026-27-r1');
  });

  it('writes the season file and a report that match the schema', async () => {
    await run();
    const saved = SeasonData.parse(
      JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8')),
    );
    expect(saved.meta.homeTeamId).toBe('wku');
    const report = JSON.parse(
      await readFile(path.join(dir, 'season/2026-27-mbb.report.json'), 'utf8'),
    ) as {
      kind: string;
    };
    expect(report.kind).toBe('season');
  });

  it('is safe to rerun: same ids, same version, no logo downloads', async () => {
    const first = await run();
    const idsBefore = Object.keys(first.result.data.teams).sort();
    const second = await run();
    expect(Object.keys(second.result.data.teams).sort()).toEqual(idsBefore);
    expect(second.result.data.meta.version).toBe('2026-27-r1');
    expect(second.client.byteRequests).toEqual([]);
    expect(second.result.downloaded).toBe(0);
    expect(second.result.unchanged).toBeGreaterThan(0);
  });

  it('bumps the version and drops a player who left when the roster changes', async () => {
    await run();
    const roster = structuredClone(fixture('mbb-roster-98.json')) as { athletes: { id: string }[] };
    const left = roster.athletes.shift();
    const { result } = await run({ roster });
    expect(result.data.meta.version).toBe('2026-27-r2');
    expect(result.data.players[`wku-mbb-${left?.id}`]).toBeUndefined();
  });

  it('reports a failed home roster as an error and a failed other roster as a warning', async () => {
    const { result } = await run({ failRosterFor: '98' });
    const failed = result.report.issues.find((i) => i.code === 'roster_failed');
    expect(failed?.severity).toBe('error');

    const other = await run({ failRosterFor: '2335' });
    const issue = other.result.report.issues.find((i) => i.code === 'roster_failed');
    expect(issue?.severity).toBe('warning');
  });

  it('notes the teams it added', async () => {
    const { result } = await run();
    expect(result.report.notes.some((n) => n.startsWith('Added'))).toBe(true);
    const again = await run();
    expect(again.result.report.notes.some((n) => n.startsWith('Added'))).toBe(false);
  });
});

describe('assignTeamId', () => {
  const page = (id: string, location: string) =>
    EspnTeamResponse.parse({ team: { id, displayName: `${location} Team`, location } }).team;
  const team = (id: string, school: string, sport: 'mbb' | 'football', espn: string): Team =>
    ({
      id,
      school,
      sourceIds: { [sport]: { espn, ncaa: null, sidearm: null } },
    }) as unknown as Team;

  it('uses a pin first', () => {
    expect(assignTeamId(page('98', 'Western Kentucky'), 'mbb', {}, config)).toEqual({
      id: 'wku',
      isNew: true,
    });
  });
  it('keeps the id of a school already known from another sport', () => {
    const existing = { liberty: team('liberty', 'Liberty', 'football', '2335') };
    expect(assignTeamId(page('2335', 'Liberty'), 'mbb', existing, config)).toEqual({
      id: 'liberty',
      isNew: false,
    });
  });
  it('matches by ESPN id before name', () => {
    const existing = { lib: team('lib', 'Liberty', 'mbb', '2335') };
    expect(assignTeamId(page('2335', 'Liberty Renamed'), 'mbb', existing, config).id).toBe('lib');
  });
  it('numbers an id taken by a different team', () => {
    const existing = { miami: team('miami', 'Miami (FL)', 'mbb', '2390') };
    const result = assignTeamId(page('193', 'Miami'), 'mbb', existing, config);
    expect(result).toEqual({ id: 'miami-2', isNew: true });
  });
  it('slugifies punctuation and ampersands', () => {
    expect(slugify('Texas A&M-Corpus Christi')).toBe('texas-a-and-m-corpus-christi');
  });
});

describe('teams and rosters', () => {
  it('picks the default and dark logos', () => {
    const logos = pickLogos([
      { href: 'a', rel: ['full', 'default'] },
      { href: 'b', rel: ['full', 'dark'] },
    ] as never);
    expect(logos.primary?.href).toBe('a');
    expect(logos.onDark?.href).toBe('b');
    expect(pickLogos(undefined)).toEqual({ primary: null, onDark: null });
  });

  it('applies hand-kept name fixes and ignores bad colors', () => {
    const espn = EspnTeamResponse.parse({
      team: {
        id: '1',
        displayName: 'X Y',
        location: 'X',
        name: 'Y',
        color: 'zzz',
        alternateColor: 'FFFFFF',
      },
    }).team;
    const built = buildTeam({
      espn,
      id: 'x',
      sport: 'mbb',
      existing: undefined,
      conference: null,
      config: { pins: {}, names: { x: { abbrev: 'XX', mascot: 'Yaks' } } },
      fetchedAt: '2026-12-05T15:00:00.000Z',
      logoPaths: { primary: null, onDark: null },
    });
    expect(built.abbrev).toBe('XX');
    expect(built.mascot).toBe('Yaks');
    expect(built.colors).toEqual({ primary: null, secondary: 'ffffff' });
  });

  it('skips an unreadable athlete and flattens football groups', () => {
    const athlete = { id: '1', firstName: 'A', lastName: 'B', displayName: 'A B', jersey: '' };
    const mapped = mapRoster({
      athletes: [{ position: 'QB', items: [athlete] }, { nonsense: true }, athlete],
      teamId: 't',
      sport: 'football',
      season: '2026',
      fetchedAt: '2026-12-05T15:00:00.000Z',
    });
    expect(mapped.players).toHaveLength(2);
    expect(mapped.skipped).toBe(1);
    expect(mapped.players[0]?.jersey).toBeNull();
    expect(mapped.players[0]?.id).toBe('t-football-1');
  });
});

describe('downloadAsset', () => {
  it('downloads once, skips while unchanged, and refetches on a new version or a damaged file', async () => {
    const client = fakeClient();
    const manifest = await loadManifest(dir);
    const call = (version: string | null) =>
      downloadAsset({
        client,
        url: 'https://x/a.png',
        version,
        relPath: 'logos/a.png',
        root: dir,
        manifest,
      });
    expect(await call('v1')).toBe('downloaded');
    await saveManifest(dir, manifest);
    expect(await call('v1')).toBe('unchanged');
    expect(await call('v2')).toBe('downloaded');
    await rm(path.join(dir, 'logos/a.png'));
    expect(await call('v2')).toBe('downloaded');
    expect(client.byteRequests).toHaveLength(3);
  });
});

describe('validateSeason', () => {
  it('makes a missing home logo an error and a missing other logo a warning', () => {
    const noLogo = (id: string) =>
      ({
        id,
        school: id,
        colors: { primary: 'ffffff', secondary: null },
        logos: { primary: null, onDark: null, onLight: null },
      }) as unknown as Team;
    const issues = validateSeason({
      sport: 'mbb',
      homeTeamId: 'wku',
      teams: { wku: noLogo('wku'), liberty: noLogo('liberty') },
      players: {},
      touched: ['wku', 'liberty'],
      rosterTeams: [],
      rosterFailures: [],
      skippedPlayers: 0,
      warnings: ['network blip'],
    });
    expect(issues.find((i) => i.entity === 'teams.wku')?.severity).toBe('error');
    expect(issues.find((i) => i.entity === 'teams.liberty')?.severity).toBe('warning');
    expect(issues.some((i) => i.code === 'source_warning')).toBe(true);
  });
});
