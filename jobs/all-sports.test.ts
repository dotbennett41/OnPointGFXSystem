import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, SPORTS, SeasonData, Snapshot } from '@extra-point/schema';
import type { EspnSport } from './adapters/espn/endpoints.ts';
import { loadScope, loadTeamConfig } from './shared/config.ts';
import { NOW, config, fakeClient, nowFor, scope } from './shared/fake-espn.ts';
import { runSeason } from './season/run.ts';
import { runWeekly } from './weekly/run.ts';

// Every sport the system covers, run through season setup and the weekly pull against recorded
// ESPN responses. The facts checked here are in the fixtures: they were read from the real feed
// on 2026-12-05, one recorded scoreboard day per sport.

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'all-sports-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const setup = (sport: EspnSport, now = nowFor(sport)) =>
  runSeason({
    client: fakeClient(),
    scope,
    teamConfig: config,
    sport,
    season: '2026-27',
    dataDir: dir,
    now,
  });
const pull = (sports: EspnSport[], now = nowFor(sports[0] ?? 'mbb')) =>
  runWeekly({ client: fakeClient(), scope, sports, dataDir: dir, now });
const latestSnapshot = async () => {
  const latest = Manifest.parse(JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')));
  return Snapshot.parse(JSON.parse(await readFile(path.join(dir, latest.snapshot), 'utf8')));
};
const codes = (report: { issues: { code: string }[] }) => report.issues.map((i) => i.code);

describe('football', () => {
  it('reads the roster groups and the recorded game day, overtime included', async () => {
    const { data, report } = await setup('football');
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(data.teams['wku']?.sourceIds.football?.espn).toBe('98');
    const wku = Object.values(data.players).filter((p) => p.teamId === 'wku');
    expect(wku.length).toBeGreaterThan(50);
    expect(wku.every((p) => p.sport === 'football')).toBe(true);

    const { status } = await pull(['football']);
    expect(status.ok).toBe(true);
    const games = Object.values((await latestSnapshot()).games);
    const wkuWin = games.find((g) => g.id === 'football-2026-11-14-wku-school-55');
    expect(wkuWin?.score).toEqual({ home: 34, away: 24 });
    expect(wkuWin?.periods).toHaveLength(4);
    // A recorded game that went to overtime has a fifth period.
    expect(games.some((g) => g.periods?.length === 5)).toBe(true);
  });
});

describe('volleyball', () => {
  it('has no ESPN roster, says so as a warning, and still pulls games with set scores', async () => {
    const { data, report } = await setup('volleyball');
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(codes(report)).toContain('roster_manual');
    expect(Object.values(data.players).filter((p) => p.sport === 'volleyball')).toEqual([]);

    expect((await pull(['volleyball'])).status.ok).toBe(true);
    const sweep = (await latestSnapshot()).games['volleyball-2026-11-21-wku-new-mexico-state'];
    expect(sweep?.score).toEqual({ home: 3, away: 0 });
    // Sets, not quarters: three of them for a sweep.
    expect(sweep?.periods).toHaveLength(3);
  });
});

describe('women’s soccer', () => {
  it('finds the conference from the teams’ own pages, since ESPN lists no members', async () => {
    const { data, report } = await setup('wsoccer');
    expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(codes(report)).toContain('roster_manual');
    // The warning names what happened, so the student lead is not left guessing.
    expect(report.issues.map((i) => i.message).join('\n')).toContain('No conference members found');
    const members = Object.values(data.teams).filter((t) => t.conference === 'Conference USA');
    expect(members.map((t) => t.id)).toContain('wku');
    expect(members.length).toBeGreaterThan(5);
  });

  it('keeps draws as draws and pulls the season', async () => {
    await setup('wsoccer');
    const { status } = await pull(['wsoccer']);
    expect(status.ok).toBe(true);
    const games = Object.values((await latestSnapshot()).games);
    expect(games.some((g) => g.score && g.score.home === g.score.away)).toBe(true);
    expect((await readSeason()).teams['wku']?.sourceIds.wsoccer?.espn).toBe('20324');
  });
});

describe('baseball and softball before their season', () => {
  for (const sport of ['baseball', 'softball'] as const) {
    it(`${sport}: uses last season's conference list when ESPN has not posted the new one`, async () => {
      const { data, report } = await setup(sport);
      expect(report.issues.filter((i) => i.severity === 'error')).toEqual([]);
      const message = report.issues.map((i) => i.message).join('\n');
      expect(message).toContain(`ESPN has no 2027 conference list yet for ${sport}`);
      const members = Object.values(data.teams).filter((t) => t.conference === 'Conference USA');
      expect(members.length).toBeGreaterThanOrEqual(12);
      // ESPN has the roster, though not photos.
      const wku = Object.values(data.players).filter(
        (p) => p.teamId === 'wku' && p.sport === sport,
      );
      expect(wku.length).toBeGreaterThan(30);
      expect(wku.every((p) => p.headshot.original === null)).toBe(true);

      expect((await pull([sport])).status.ok).toBe(true);
    });
  }

  it('baseball: a recorded nine-inning line score comes through', async () => {
    await setup('baseball');
    await pull(['baseball']);
    const games = Object.values((await latestSnapshot()).games);
    expect(games.some((g) => g.periods?.length === 9)).toBe(true);
  });
});

describe('all seven sports in one season file and one snapshot', () => {
  const ALL: EspnSport[] = [
    'mbb',
    'wbb',
    'football',
    'baseball',
    'softball',
    'volleyball',
    'wsoccer',
  ];

  it('keeps WKU as one team across them and one record per sport', async () => {
    for (const sport of ALL) await setup(sport, NOW);
    const season = SeasonData.parse(
      JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8')),
    );
    expect(Object.keys(season.teams['wku']?.sourceIds ?? {}).sort()).toEqual([...ALL].sort());

    const { status } = await pull(ALL, NOW);
    expect(status.ok).toBe(true);
    const snapshot = await latestSnapshot();
    const sports = new Set(Object.values(snapshot.games).map((g) => g.sport));
    expect([...sports].sort()).toEqual([...ALL].sort());
    const games = Object.values(snapshot.games);
    expect(new Set(games.map((g) => g.id)).size).toBe(games.length);
    const wkuRecords = snapshot.records.filter((r) => r.teamId === 'wku').map((r) => r.sport);
    expect(wkuRecords.sort()).toEqual([...ALL].sort());
  });

  it('turns a sport off by leaving it out of the pull, without touching its season data', async () => {
    for (const sport of ALL) await setup(sport, NOW);
    await pull(['mbb', 'wbb'], NOW);
    const sports = new Set(Object.values((await latestSnapshot()).games).map((g) => g.sport));
    expect([...sports].sort()).toEqual(['mbb', 'wbb']);
    expect((await readSeason()).teams['wku']?.sourceIds.football?.espn).toBe('98');
  });
});

async function readSeason() {
  return SeasonData.parse(
    JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8')),
  );
}

describe('the real configuration', () => {
  it('covers every sport the schema knows, and pins WKU for each', async () => {
    const real = await loadScope();
    const teams = await loadTeamConfig();
    for (const sport of SPORTS) {
      const entry = real.sports[sport];
      expect(entry, `${sport} is in config/scope.json`).toBeDefined();
      expect(teams.pins[`${sport}:${entry?.homeEspnId}`], `${sport} pin`).toBe('wku');
    }
  });

  it('sets WKU red by hand, because the feed reports black for it', async () => {
    // WKU's current web red is Pantone 186, #B01E24 (wku.edu/web-cms/best-practices/colors).
    // ESPN sends 000000, which would draw every WKU panel black.
    const teams = await loadTeamConfig();
    expect(teams.colors['wku']?.primary?.replace('#', '').toLowerCase()).toBe('b01e24');
  });

  it('uses the feed alternate color where its primary is black', async () => {
    // ESPN sends 000000 as the primary for these, and a real color as the alternate.
    const teams = await loadTeamConfig();
    const primary = (id: string) => teams.colors[id]?.primary?.replace('#', '').toLowerCase();
    expect(primary('vanderbilt')).toBe('cfae70');
    expect(primary('union-tn')).toBe('c60000');
    expect(primary('missouri')).toBe('f1b82d');
  });

  it('sets the four Conference USA colors the feed gets wrong or leaves out, from each logo', async () => {
    // Kennesaw State and Dallas Baptist have no color in the feed; Louisiana Tech and Middle
    // Tennessee have one far from their logos. Each value is the main color measured in the logo.
    const teams = await loadTeamConfig();
    const primary = (id: string) => teams.colors[id]?.primary?.replace('#', '').toLowerCase();
    expect(primary('kennesaw-state')).toBe('fdbb30');
    expect(primary('dallas-baptist')).toBe('00153e');
    expect(primary('louisiana-tech')).toBe('003087');
    expect(primary('middle-tennessee')).toBe('036db7');
  });
});
