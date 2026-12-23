import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SeasonData } from '@extra-point/schema';
import type { Scope } from '../shared/config.ts';
import { NOW, config, fakeClient, scope } from '../shared/fake-espn.ts';
import { readJsonFile } from '../shared/files.ts';
import type { CutoutFn } from './cutout.ts';
import { runSeason } from './run.ts';

let dir: string;
let manualDir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'headshots-'));
  manualDir = path.join(dir, 'manual');
  await mkdir(path.join(manualDir, 'headshots'), { recursive: true });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const withHeadshots = (mode: 'home' | 'conference' | 'schedule' | 'none'): Scope => ({
  ...scope,
  sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, headshots: mode } },
});

// A cutout that records what it was asked to do instead of running Python.
function fakeCutout() {
  const calls: string[] = [];
  const cutout: CutoutFn = async (input, output) => {
    calls.push(path.basename(input));
    await writeFile(output, `webp of ${await readFile(input, 'utf8')}`);
    return { removedBackground: input.endsWith('.jpg') };
  };
  return { cutout, calls };
}

describe('headshots "schedule"', () => {
  it('also makes cutouts for non-conference opponents, and "conference" does not', async () => {
    const outside = ['2534', '45', '48'];
    const run = async (headshots: 'conference' | 'schedule') => {
      const { cutout } = fakeCutout();
      const { data, report } = await runSeason({
        client: fakeClient({ outsideConference: outside }),
        scope: {
          ...scope,
          sports: {
            ...scope.sports,
            mbb: { ...scope.sports['mbb']!, headshots, rosterTeams: 'schedule' },
          },
        },
        teamConfig: config,
        sport: 'mbb',
        season: '2026-27',
        dataDir: path.join(dir, headshots),
        manualDir,
        cutout,
        now: NOW,
      });
      const away = Object.values(data.players).filter(
        (p) => data.teams[p.teamId]?.conference !== 'Conference USA',
      );
      return { away, have: away.filter((p) => p.headshot.cutout), notes: report.notes.join('\n') };
    };
    const conference = await run('conference');
    expect(conference.away.length).toBeGreaterThan(0);
    expect(conference.have).toEqual([]);
    const schedule = await run('schedule');
    const possible = schedule.away.filter((p) => p.headshot.original);
    expect(possible.length).toBeGreaterThan(0);
    expect(schedule.have.length).toBe(possible.length);
    expect(schedule.notes).toContain(
      `Headshots of non-conference opponents: ${possible.length} of ${schedule.away.length} have one`,
    );
  });
});

const setup = async (options: {
  mode?: 'home' | 'conference' | 'schedule' | 'none';
  cutout: CutoutFn;
  client?: ReturnType<typeof fakeClient>;
}) => {
  const client = options.client ?? fakeClient();
  const result = await runSeason({
    client,
    scope: withHeadshots(options.mode ?? 'home'),
    teamConfig: config,
    sport: 'mbb',
    season: '2026-27',
    dataDir: path.join(dir, 'data'),
    manualDir,
    cutout: options.cutout,
    now: NOW,
  });
  const season = SeasonData.parse(await readJsonFile(path.join(dir, 'data/season/2026-27.json')));
  return { result, season, client };
};

const photoDownloads = (client: ReturnType<typeof fakeClient>) =>
  client.byteRequests.filter((url) => url.includes('/headshots/'));

describe('headshots in season setup', () => {
  it("makes a cutout for each of WKU's players, from ESPN's photo", async () => {
    const { cutout, calls } = fakeCutout();
    const { season, result, client } = await setup({ cutout });
    const wku = Object.values(season.players).filter((p) => p.teamId === 'wku');
    expect(wku.length).toBeGreaterThan(10);
    for (const player of wku) {
      expect(player.headshot.cutout).toBe(`assets/headshots/${player.id}.webp`);
      expect(player.headshot.source).toBe('espn');
      expect(player.headshot.original).toMatch(/^https:\/\/a\.espncdn\.com\/i\/headshots\//);
    }
    expect(calls.length).toBe(wku.length);
    expect(photoDownloads(client).length).toBe(wku.length);
    expect(result.report.notes.join('\n')).toContain(
      `Headshots: ${wku.length} cut out, 0 unchanged`,
    );
    // Other teams' players are left alone, and keep only ESPN's link.
    const other = Object.values(season.players).find((p) => p.teamId !== 'wku');
    expect(other?.headshot.cutout).toBeNull();
    // The cutout is published with the site; the photo as downloaded is not.
    await stat(path.join(dir, 'data/assets/headshots/wku-mbb-5460050.webp'));
    await stat(path.join(dir, 'data/originals/headshots/wku-mbb-5460050.png'));
  });

  it('downloads and cuts nothing the second time, and the season version stays', async () => {
    const first = fakeCutout();
    await setup({ cutout: first.cutout });
    const second = fakeCutout();
    const again = await setup({ cutout: second.cutout });
    expect(second.calls).toEqual([]);
    expect(photoDownloads(again.client)).toEqual([]);
    expect(again.season.meta.version).toBe('2026-27-r1');
    expect(again.result.report.notes.join('\n')).toContain('0 cut out');
  });

  it('cuts again when the photo changes, and when the picture step changes', async () => {
    const first = fakeCutout();
    await setup({ cutout: first.cutout });
    // ESPN posts a new photo at the same address.
    const changed = fakeClient();
    const original = changed.getBytes.bind(changed);
    changed.getBytes = async (url) =>
      url.includes('5460050') ? new TextEncoder().encode('a new photo') : original(url);
    const manifestPath = path.join(dir, 'data/originals/manifest.json');
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, object>;
    // The file on disk no longer matches its hash, which is how a changed photo shows up.
    await writeFile(path.join(dir, 'data/originals/headshots/wku-mbb-5460050.png'), 'tampered');
    expect(Object.keys(manifest).length).toBeGreaterThan(10);
    const second = fakeCutout();
    await setup({ cutout: second.cutout, client: changed });
    expect(second.calls).toEqual(['wku-mbb-5460050.png']);
  });

  it("uses a photo named in the manual CSV instead of ESPN's, and says the source is manual", async () => {
    await writeFile(
      path.join(manualDir, 'mbb.csv'),
      'team,id,jersey,headshot\nwku,wku-mbb-5460050,,adebayo.jpg\n',
    );
    await writeFile(path.join(manualDir, 'headshots', 'adebayo.jpg'), 'my own photo');
    const { cutout, calls } = fakeCutout();
    const { season, client } = await setup({ cutout });
    const player = season.players['wku-mbb-5460050'];
    expect(player?.headshot).toEqual({
      cutout: 'assets/headshots/wku-mbb-5460050.webp',
      original: 'config/manual/headshots/adebayo.jpg',
      source: 'manual',
    });
    expect(calls).toContain('adebayo.jpg');
    expect(photoDownloads(client).some((url) => url.includes('5460050'))).toBe(false);
    expect(
      await readFile(path.join(dir, 'data/assets/headshots/wku-mbb-5460050.webp'), 'utf8'),
    ).toBe('webp of my own photo');
  });

  it('warns about a missing manual photo and about a photo that fails, and carries on', async () => {
    await writeFile(
      path.join(manualDir, 'mbb.csv'),
      'team,id,headshot\nwku,wku-mbb-5460050,nothere.jpg\n',
    );
    const failing: CutoutFn = async (input, output) => {
      if (input.includes('5313164')) throw new Error('cannot read the photo');
      return fakeCutout().cutout(input, output);
    };
    const { season, result } = await setup({ cutout: failing });
    const messages = result.report.issues.map((i) => i.message).join('\n');
    expect(messages).toContain(
      'Headshot for Joseph Adebayo failed: the photo config/manual/headshots/nothere.jpg is missing',
    );
    expect(messages).toContain('Headshot for Armelo Boone failed: cannot read the photo');
    expect(season.players['wku-mbb-5460050']?.headshot.cutout).toBeNull();
    expect(season.players['wku-mbb-5313164']?.headshot.cutout).toBeNull();
    expect(season.players['wku-mbb-5312342']?.headshot.cutout).not.toBeNull();
    expect(result.report.issues.filter((i) => i.severity === 'error')).toEqual([]);
  });

  it("does nothing when the sport's headshots setting is none", async () => {
    const { cutout, calls } = fakeCutout();
    const { client, result } = await setup({ cutout, mode: 'none' });
    expect(calls).toEqual([]);
    expect(photoDownloads(client)).toEqual([]);
    expect(result.report.notes.join('\n')).not.toContain('Headshots:');
  });

  it('makes them for every conference player when asked', async () => {
    const { cutout, calls } = fakeCutout();
    const { season } = await setup({ cutout, mode: 'conference' });
    const withCutout = Object.values(season.players).filter((p) => p.headshot.cutout);
    expect(new Set(withCutout.map((p) => p.teamId)).size).toBeGreaterThan(1);
    expect(calls.length).toBe(withCutout.length);
  });
});
