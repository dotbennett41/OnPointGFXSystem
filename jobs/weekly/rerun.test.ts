import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, Snapshot } from '@extra-point/schema';
import type { Scope } from '../shared/config.ts';
import { NOW, config, fakeClient, scope } from '../shared/fake-espn.ts';
import { readJsonFile } from '../shared/files.ts';
import type { CutoutFn } from '../season/cutout.ts';
import { runSeason } from '../season/run.ts';
import { runWeekly } from './run.ts';

// Phase 2's done-when: a second run the same day makes no repeat downloads. The weekly pull
// downloads no pictures at all, apart from the headshot check, which asks once a week. This runs
// the whole chain, season setup with headshots and then the weekly pull twice, and counts.
let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'rerun-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const withHeadshots: Scope = {
  ...scope,
  sports: { ...scope.sports, mbb: { ...scope.sports['mbb']!, headshots: 'home' } },
};
const okCutout: CutoutFn = async (input, output) => {
  await writeFile(output, await readFile(input));
  return { removedBackground: false };
};
const manualDir = () => path.join(dir, 'none');

// What a snapshot says, without the fields that are only "when this was fetched".
const content = (snapshot: Snapshot) =>
  JSON.stringify(snapshot, (key, value: unknown) =>
    ['generatedAt', 'fetchedAt', 'asOf'].includes(key) ? undefined : value,
  );

describe('running twice on the same day', () => {
  it('downloads nothing the second time, in season setup or in the weekly pull', async () => {
    const setupOnce = () => {
      const client = fakeClient();
      return runSeason({
        client,
        scope: withHeadshots,
        teamConfig: config,
        sport: 'mbb',
        season: '2026-27',
        dataDir: dir,
        manualDir: manualDir(),
        cutout: okCutout,
        now: NOW,
      }).then((result) => ({ result, client }));
    };
    const first = await setupOnce();
    expect(first.client.byteRequests.length).toBeGreaterThan(30); // logos and photos
    const second = await setupOnce();
    expect(second.client.byteRequests).toEqual([]);
    expect(second.result.report.notes.join('\n')).toContain('0 cut out');

    const pull = (now: () => Date) => {
      const client = fakeClient();
      return runWeekly({
        client,
        scope: withHeadshots,
        teamConfig: config,
        sports: ['mbb'],
        dataDir: dir,
        manualDir: manualDir(),
        cutout: okCutout,
        now,
      }).then((result) => ({ result, client }));
    };
    const one = await pull(NOW);
    const two = await pull(() => new Date('2026-12-05T19:30:00.000Z'));
    expect(one.client.byteRequests).toEqual([]);
    expect(two.client.byteRequests).toEqual([]);

    // The two snapshots say the same thing, and each is a valid, separate file.
    const snapshots = await Promise.all(
      ['20261205T150000Z', '20261205T193000Z'].map(async (stamp) =>
        Snapshot.parse(await readJsonFile(path.join(dir, `snapshots/2026-W49-${stamp}.json`))),
      ),
    );
    expect(content(snapshots[0]!)).toBe(content(snapshots[1]!));
    const latest = Manifest.parse(await readJsonFile(path.join(dir, 'latest.json')));
    expect(latest.snapshot).toContain('20261205T193000Z');
  });
});
