import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Manifest, SeasonData, Snapshot } from '@extra-point/schema';
import type { Scope } from '../shared/config.ts';
import { NOW, config, fakeClient, scope } from '../shared/fake-espn.ts';
import { runSeason } from '../season/run.ts';
import { checkData, failures, formatChecks } from './acceptance.ts';
import { runWeekly } from './run.ts';

// Only men's basketball is run here, so only it is asked about.
const mbbOnly: Scope = { ...scope, sports: { mbb: scope.sports['mbb']! } };

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'accept-'));
  await runSeason({
    client: fakeClient(),
    scope: mbbOnly,
    teamConfig: config,
    sport: 'mbb',
    season: '2026-27',
    dataDir: dir,
    now: NOW,
  });
  await runWeekly({
    client: fakeClient(),
    scope: mbbOnly,
    sports: ['mbb'],
    dataDir: dir,
    now: NOW,
  });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('the Phase 2 data check', () => {
  it('passes on a weekly run that covers the sport', async () => {
    const checks = await checkData(dir, mbbOnly);
    expect(failures(checks)).toEqual([]);
    const text = formatChecks(checks);
    expect(text).toContain('Phase 2 data check: PASSED');
    expect(text).toMatch(/mbb: All \d+ Conference USA teams have a record/);
    expect(text).toMatch(/mbb: Season stats: \d+ player lines/);
  });

  it('fails when a conference team loses its record', async () => {
    const latest = Manifest.parse(
      JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')),
    );
    const file = path.join(dir, latest.snapshot);
    const snapshot = Snapshot.parse(JSON.parse(await readFile(file, 'utf8')));
    const dropped = snapshot.records.find((r) => r.teamId !== 'wku' && r.conference !== null)!;
    const season = SeasonData.parse(
      JSON.parse(await readFile(path.join(dir, 'season/2026-27.json'), 'utf8')),
    );
    snapshot.records = snapshot.records.filter((r) => r.teamId !== dropped.teamId);
    await writeFile(file, JSON.stringify(snapshot));
    const bad = failures(await checkData(dir, mbbOnly));
    expect(bad.map((c) => c.text).join('\n')).toContain(
      `have no record: ${season.teams[dropped.teamId]!.school}`,
    );
  });

  it('fails when there are no season stats for a sport that has them', async () => {
    const latest = Manifest.parse(
      JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')),
    );
    const file = path.join(dir, latest.snapshot);
    const snapshot = Snapshot.parse(JSON.parse(await readFile(file, 'utf8')));
    snapshot.stats = [];
    snapshot.leaders = [];
    await writeFile(file, JSON.stringify(snapshot));
    const text = failures(await checkData(dir, mbbOnly)).map((c) => c.text);
    expect(text).toContain('No season stats, but this sport is set up for them');
    expect(text).toContain('No leader lists');
  });

  it("checks the game stats: present, tied to games and players, and covering WKU's latest games", async () => {
    const text = formatChecks(await checkData(dir, mbbOnly));
    expect(text).toMatch(/mbb: Game stats: \d+ player lines for \d+ games/);
  });

  it('fails when game stats are gone, or point at a game that is not in the snapshot', async () => {
    const latest = Manifest.parse(
      JSON.parse(await readFile(path.join(dir, 'latest.json'), 'utf8')),
    );
    const file = path.join(dir, latest.snapshot);
    const snapshot = Snapshot.parse(JSON.parse(await readFile(file, 'utf8')));
    const bad = structuredClone(snapshot);
    bad.stats = bad.stats.filter((s) => s.scope !== 'game');
    await writeFile(file, JSON.stringify(bad));
    expect(
      (await checkData(dir, mbbOnly)).filter((c) => c.level === 'fail').map((c) => c.text),
    ).toContain('No game stats, but this sport is set up for them');
    const orphan = structuredClone(snapshot);
    orphan.stats = orphan.stats.map((s) => (s.scope === 'game' ? { ...s, gameId: 'nope' } : s));
    await writeFile(file, JSON.stringify(orphan));
    expect(
      (await checkData(dir, mbbOnly))
        .filter((c) => c.level === 'fail')
        .map((c) => c.text)
        .join('\n'),
    ).toContain('point at a game or player the snapshot does not have');
  });

  it('fails when a sport in season has no games, and asks for the baseball roster', async () => {
    const wider: Scope = {
      ...scope,
      sports: {
        mbb: scope.sports['mbb']!,
        wbb: scope.sports['wbb']!,
        baseball: scope.sports['baseball']!,
      },
    };
    const text = failures(await checkData(dir, wider)).map((c) => `${c.sport}: ${c.text}`);
    expect(text).toContain('wbb: No WKU games');
    expect(text).toContain('baseball: The baseball preseason roster is not in the season data');
  });

  it('fails clearly when nothing was published', async () => {
    const empty = await mkdtemp(path.join(tmpdir(), 'accept-empty-'));
    const bad = failures(await checkData(empty, mbbOnly));
    expect(bad[0]?.text).toContain('there is no published week');
    await rm(empty, { recursive: true, force: true });
  });
});
