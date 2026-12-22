import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SeasonData, type Team } from '@extra-point/schema';
import { EspnTeamResponse } from '../adapters/espn/types.ts';
import { NOW, config, fakeClient, fixture, scope, type FakeOptions } from '../shared/fake-espn.ts';
import { TeamConfig } from '../shared/config.ts';
import { downloadAsset, loadManifest, saveManifest } from './assets.ts';
import { mapRoster } from './roster.ts';
import { runSeason, validateSeason } from './run.ts';
import { assignTeamId, buildTeam, pickLogos, slugify } from './teams.ts';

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

const runWithConfig = (colors: unknown) =>
  runSeason({
    client: fakeClient({}),
    scope,
    teamConfig: TeamConfig.parse({ pins: config.pins, names: {}, colors }),
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    now: NOW,
  }).then((result) => ({ result }));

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

  describe('whose rosters are collected', () => {
    const withRosters = (rosterTeams: 'conference' | 'schedule') =>
      runSeason({
        // Three teams on WKU's schedule are in another conference.
        client: fakeClient({ outsideConference: ['2534', '45', '48'] }),
        scope: {
          ...scope,
          sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, rosterTeams } },
        },
        teamConfig: config,
        sport: 'mbb',
        season: '2026-27',
        dataDir: dir,
        now: NOW,
      });
    const rostered = (data: { players: Record<string, { teamId: string }> }) =>
      new Set(Object.values(data.players).map((p) => p.teamId));

    it('is the conference and WKU by default, so a non-conference opponent has no players', async () => {
      const { data } = await withRosters('conference');
      const outside = Object.values(data.teams).filter(
        (t) => t.conference !== 'Conference USA' && t.id !== 'wku',
      );
      expect(outside.length).toBeGreaterThan(0);
      for (const team of outside) expect(rostered(data).has(team.id)).toBe(false);
    });

    it('also takes every team on the schedule when asked, with a roster each', async () => {
      const { data } = await withRosters('schedule');
      const outside = Object.values(data.teams).filter(
        (t) => t.conference !== 'Conference USA' && t.id !== 'wku',
      );
      expect(outside.length).toBeGreaterThan(0);
      for (const team of outside) expect(rostered(data).has(team.id)).toBe(true);
    });

    it('still makes headshots only for the conference, not for those opponents', async () => {
      const { data } = await withRosters('schedule');
      const outside = new Set(
        Object.values(data.teams)
          .filter((t) => t.conference !== 'Conference USA' && t.id !== 'wku')
          .map((t) => t.id),
      );
      const withPhoto = Object.values(data.players).filter(
        (p) => outside.has(p.teamId) && p.headshot.cutout,
      );
      expect(withPhoto).toEqual([]);
    });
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

  it('applies a hand-set color and warns about an override for a team that does not exist', async () => {
    const { result } = await runWithConfig({
      wku: { primary: '#C60C30' },
      nobody: { primary: '123456' },
    });
    expect(result.data.teams['wku']?.colors.primary).toBe('c60c30');
    const messages = result.report.issues.map((i) => i.message);
    expect(messages).toContain('config/teams.json has a color override for unknown team "nobody"');
    expect(messages.filter((m) => m.includes('override'))).toHaveLength(1);
  });

  it('sets up a second sport on the same season file without disturbing the first', async () => {
    await run();
    const wbb = await runSeason({
      client: fakeClient(),
      scope,
      teamConfig: config,
      sport: 'wbb',
      season: '2026-27',
      dataDir: dir,
      now: NOW,
    });
    const { data, report } = wbb;
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);

    // WKU is one team across sports: same id, and a source id for each.
    expect(data.teams['wku']?.sourceIds.mbb?.espn).toBe('98');
    expect(data.teams['wku']?.sourceIds.wbb?.espn).toBe('98');
    // Both rosters are kept side by side.
    const wku = Object.values(data.players).filter((p) => p.teamId === 'wku');
    expect(wku.some((p) => p.sport === 'mbb')).toBe(true);
    expect(wku.some((p) => p.sport === 'wbb')).toBe(true);
    // The report is written per sport.
    await stat(path.join(dir, 'season/2026-27-wbb.report.json'));
    await stat(path.join(dir, 'season/2026-27-mbb.report.json'));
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
      config: {
        pins: {},
        names: { x: { abbrev: 'XX', mascot: 'Yaks' } },
        colors: {},
        ncaaNames: {},
        confirmed: [],
      },
      fetchedAt: '2026-12-05T15:00:00.000Z',
      logoPaths: { primary: null, onDark: null },
    });
    expect(built.abbrev).toBe('XX');
    expect(built.mascot).toBe('Yaks');
    expect(built.colors).toEqual({ primary: null, secondary: 'ffffff' });
  });

  it('lets a hand-set color replace the feed color slot by slot', () => {
    const espn = EspnTeamResponse.parse({
      team: {
        id: '1',
        displayName: 'X Y',
        location: 'X',
        name: 'Y',
        color: '182142',
        alternateColor: 'c8102e',
      },
    }).team;
    const config = TeamConfig.parse({
      pins: {},
      names: {},
      colors: { x: { secondary: '#FFD100' } },
    });
    const built = buildTeam({
      espn,
      id: 'x',
      sport: 'mbb',
      existing: undefined,
      conference: null,
      config,
      fetchedAt: '2026-12-05T15:00:00.000Z',
      logoPaths: { primary: null, onDark: null },
    });
    // Only the slot that is set changes. The hash and case are normalized away.
    expect(built.colors).toEqual({ primary: '182142', secondary: 'ffd100' });
  });

  it('color fixes reach teams of every sport, not only the one being run', async () => {
    await run();
    // A team only another sport plays: it is in the shared file, and this run does not fetch it.
    const file = path.join(dir, 'season/2026-27.json');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    saved.teams['dallas-baptist'] = {
      ...saved.teams['wku'],
      id: 'dallas-baptist',
      conference: null,
      colors: { primary: null, secondary: 'aaaaaa' },
    };
    await writeFile(file, JSON.stringify(saved));
    const { result } = await runWithConfig({ 'dallas-baptist': { primary: '00153e' } });
    expect(result.data.teams['dallas-baptist']?.colors).toEqual({
      primary: '00153e',
      secondary: 'aaaaaa',
    });
  });

  it('rejects a color override that is not six hex digits', () => {
    expect(() =>
      TeamConfig.parse({ pins: {}, names: {}, colors: { x: { primary: 'red' } } }),
    ).toThrow();
  });

  it('accepts a teams file with no colors section', () => {
    expect(TeamConfig.parse({ pins: {}, names: {} }).colors).toEqual({});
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

describe('mapRoster names', () => {
  const map = (athlete: Record<string, unknown>) =>
    mapRoster({
      athletes: [athlete],
      teamId: 't',
      sport: 'baseball',
      season: '2026-27',
      fetchedAt: '2026-12-05T15:00:00.000Z',
    });

  it('fills an empty first name from the display name instead of failing the run', () => {
    const { players, skipped } = map({
      id: '9',
      firstName: '',
      lastName: 'Jordan Ellis',
      displayName: 'Jordan Ellis',
    });
    expect(skipped).toBe(0);
    expect(players[0]).toMatchObject({ firstName: 'Jordan', lastName: 'Ellis' });
  });

  it('copes with a one-name player', () => {
    const { players } = map({ id: '9', firstName: '', lastName: '', displayName: 'Pelé' });
    expect(players[0]).toMatchObject({ firstName: 'Pelé', lastName: 'Pelé' });
  });

  it('skips and counts a player that cannot be made valid, without failing the rest', () => {
    const { players, skipped } = map({ id: '9', firstName: '', lastName: '', displayName: '' });
    expect(players).toEqual([]);
    expect(skipped).toBe(1);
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
