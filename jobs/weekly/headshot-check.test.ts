import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, SeasonData, Snapshot } from '@extra-point/schema';
import type { Client } from '../adapters/shared/http.ts';
import type { Scope } from '../shared/config.ts';
import { NOW, config, fakeClient, fixture, scope } from '../shared/fake-espn.ts';
import { readJsonFile } from '../shared/files.ts';
import type { CutoutFn } from '../season/cutout.ts';
import { runSeason } from '../season/run.ts';
import { runWeekly } from './run.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'hs-check-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// WKU men's basketball with headshots on, in season.
const withHeadshots: Scope = {
  ...scope,
  sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, headshots: 'home' } },
};
const okCutout: CutoutFn = async (input, output) => {
  await writeFile(output, await readFile(input));
  return { removedBackground: false };
};
const noCutoutFor =
  (id: string): CutoutFn =>
  async (input, output) => {
    if (input.includes(id)) throw new Error('cannot read the photo');
    return okCutout(input, output);
  };

// A client that remembers which roster addresses it was asked for.
function watched(options: Parameters<typeof fakeClient>[0] = {}) {
  const inner = fakeClient(options);
  const rosterCalls: string[] = [];
  const client: Client & { byteRequests: string[] } = {
    byteRequests: inner.byteRequests,
    getBytes: (url) => inner.getBytes(url),
    getJson: (url) => {
      if (url.includes('/roster')) rosterCalls.push(url);
      return inner.getJson(url);
    },
  };
  return { client, rosterCalls };
}

const BOONE = '5313164';
const seasonFile = () =>
  readJsonFile(path.join(dir, 'season/2026-27.json')).then((r) => SeasonData.parse(r));
const latestSnapshot = async () => {
  const latest = Manifest.parse(await readJsonFile(path.join(dir, 'latest.json')));
  return Snapshot.parse(await readJsonFile(path.join(dir, latest.snapshot)));
};

// Season setup where one player's photo could not be made, so the weekly check has a gap.
const setupWithGap = () =>
  runSeason({
    client: fakeClient(),
    scope: withHeadshots,
    teamConfig: config,
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    manualDir: path.join(dir, 'none'),
    cutout: noCutoutFor(BOONE),
    now: NOW,
  });

const weekly = (client: Client, cutout: CutoutFn = okCutout, now = NOW, s = withHeadshots) =>
  runWeekly({
    client,
    scope: s,
    teamConfig: config,
    sports: ['mbb'],
    dataDir: dir,
    manualDir: path.join(dir, 'none'),
    cutout,
    now,
  });

describe('the weekly headshot check', () => {
  it('finds a photo ESPN has posted since season setup, and makes the cutout', async () => {
    await setupWithGap();
    expect((await seasonFile()).players[`wku-mbb-${BOONE}`]?.headshot.cutout).toBeNull();
    expect((await seasonFile()).meta.version).toBe('2026-27-r1');

    const { client, rosterCalls } = watched();
    const result = await weekly(client);
    expect(result.status.ok).toBe(true);

    const season = await seasonFile();
    expect(season.players[`wku-mbb-${BOONE}`]?.headshot).toMatchObject({
      cutout: `assets/headshots/wku-mbb-${BOONE}.webp`,
      source: 'espn',
    });
    expect(rosterCalls).toHaveLength(1);
    expect(result.report?.notes).toContain(
      "Men's basketball: headshot check found 1 new, 0 of 1 players still have none",
    );
    // New photos are a change to the season data, and the snapshot says which version it used.
    expect(season.meta.version).toBe('2026-27-r2');
    expect((await latestSnapshot()).meta.seasonDataVersion).toBe('2026-27-r2');
  });

  it('asks nothing and downloads nothing on a second run the same day', async () => {
    await setupWithGap();
    await weekly(watched().client);

    const second = watched();
    const result = await weekly(second.client);
    expect(second.rosterCalls).toEqual([]);
    expect(second.client.byteRequests).toEqual([]);
    expect((await seasonFile()).meta.version).toBe('2026-27-r2');
    expect(result.report?.notes.join('\n')).not.toContain('headshot check');
  });

  it('keeps asking, once a week, while ESPN has no photo', async () => {
    await setupWithGap();
    // ESPN's roster, with Boone's photo link taken out.
    const roster = structuredClone(fixture('mbb-roster-98.json')) as {
      athletes: { id: string; headshot?: unknown }[];
    };
    for (const a of roster.athletes) if (a.id === BOONE) delete a.headshot;

    const first = watched({ roster });
    const result = await weekly(first.client);
    expect(first.rosterCalls).toHaveLength(1);
    expect(result.report?.notes).toContain(
      "Men's basketball: headshot check found 0 new, 1 of 1 players still have none",
    );
    expect((await seasonFile()).meta.version).toBe('2026-27-r1');

    // The same day, and the next day in the same week (Sunday ends ISO week 49): not asked again.
    const sameDay = watched({ roster });
    await weekly(sameDay.client);
    expect(sameDay.rosterCalls).toEqual([]);
    const nextDay = watched({ roster });
    await weekly(nextDay.client, okCutout, () => new Date('2026-12-06T15:00:00.000Z'));
    expect(nextDay.rosterCalls).toEqual([]);

    // Next week: asked again, and this time ESPN has the photo.
    const nextWeek = watched();
    await weekly(nextWeek.client, okCutout, () => new Date('2026-12-12T15:00:00.000Z'));
    expect(nextWeek.rosterCalls).toHaveLength(1);
    expect((await seasonFile()).players[`wku-mbb-${BOONE}`]?.headshot.cutout).not.toBeNull();
  });

  it('is a warning, not a failed run, when the roster cannot be read', async () => {
    await setupWithGap();
    const result = await weekly(watched({ failRosterFor: '98' }).client);
    expect(result.status.ok).toBe(true);
    const warning = result.report?.issues.find((i) => i.code === 'headshot_check');
    expect(warning?.severity).toBe('warning');
    expect(warning?.message).toContain('could not read the roster');
  });

  it('is a warning when the photo is found but the picture step fails', async () => {
    await setupWithGap();
    const result = await weekly(watched().client, noCutoutFor(BOONE));
    expect(result.status.ok).toBe(true);
    expect(result.report?.issues.map((i) => i.message).join('\n')).toContain(
      'Headshot for Armelo Boone failed: cannot read the photo',
    );
    expect((await seasonFile()).players[`wku-mbb-${BOONE}`]?.headshot.cutout).toBeNull();
  });

  it('does nothing for a sport whose headshots setting is none', async () => {
    await setupWithGap();
    const { client, rosterCalls } = watched();
    await weekly(client, okCutout, NOW, scope);
    expect(rosterCalls).toEqual([]);
  });
});
