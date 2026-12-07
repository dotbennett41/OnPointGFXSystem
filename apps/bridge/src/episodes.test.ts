import { mkdtemp, readdir, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startBridge, type Bridge } from './server.ts';

let dir: string;
const bridges: Bridge[] = [];
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'bridge-ep-'));
});
afterEach(async () => {
  for (const b of bridges.splice(0)) await b.close();
  await rm(dir, { recursive: true, force: true });
});

const start = async (token: string | null = null) => {
  const bridge = await startBridge({
    port: 0,
    host: '127.0.0.1',
    root: null,
    stateDir: path.join(dir, 'state'),
    token,
  });
  bridges.push(bridge);
  return bridge;
};
const base = (b: Bridge) => `http://127.0.0.1:${b.port}`;
const episode = (number: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 1,
    number,
    publishedAt: '2026-12-07T15:00:00.000Z',
    publishedBy: { id: 'b', name: 'Build room' },
    stamp: { week: '2026-W49', seasonDataVersion: 'v3' },
    rundown: { id: 'r', name: 'Week 49', items: [{ id: 'a' }, { id: 'b' }] },
    overrides: [],
    ...extra,
  });
const put = (b: Bridge, n: number | string, body: string, query = '') =>
  fetch(`${base(b)}/episodes/${n}${query}`, { method: 'PUT', body });

describe('episodes on the bridge', () => {
  it('lists nothing at first', async () => {
    const b = await start();
    const res = await fetch(`${base(b)}/episodes`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ episodes: [], problems: [] });
  });

  it('stores a version, lists it newest first, and returns the file as it was sent', async () => {
    const b = await start();
    expect((await put(b, 1, episode(1))).status).toBe(201);
    expect((await put(b, 2, episode(2))).status).toBe(201);
    const list = (await (await fetch(`${base(b)}/episodes`)).json()) as {
      episodes: { number: number; name: string; items: number; machineName: string }[];
    };
    expect(list.episodes.map((e) => e.number)).toEqual([2, 1]);
    expect(list.episodes[0]).toMatchObject({
      name: 'Week 49',
      items: 2,
      machineName: 'Build room',
      stamp: { week: '2026-W49', seasonDataVersion: 'v3' },
    });
    const one = await fetch(`${base(b)}/episodes/1`);
    expect(await one.text()).toBe(episode(1));
    expect(await readdir(path.join(dir, 'state', 'episodes'))).toEqual([
      'episode-001.json',
      'episode-002.json',
    ]);
  });

  it('never replaces a version: a second write of the same number is refused and the file is unchanged', async () => {
    const b = await start();
    await put(b, 1, episode(1));
    const again = await put(b, 1, episode(1, { rundown: { id: 'r', name: 'Other', items: [] } }));
    expect(again.status).toBe(409);
    expect(await readFile(path.join(dir, 'state', 'episodes', 'episode-001.json'), 'utf8')).toBe(
      episode(1),
    );
  });

  it('refuses a file that is not an episode, or whose number does not match', async () => {
    const b = await start();
    expect((await put(b, 1, 'not json')).status).toBe(400);
    expect((await put(b, 1, '{"hello":1}')).status).toBe(400);
    const mismatch = await put(b, 1, episode(2));
    expect(mismatch.status).toBe(400);
    expect(await mismatch.text()).toContain('says version 2, not 1');
    expect(await fetch(`${base(b)}/episodes`).then((r) => r.json())).toMatchObject({
      episodes: [],
    });
  });

  it('refuses a huge file and bad version numbers', async () => {
    const b = await start();
    expect((await put(b, 1, 'x'.repeat(5_100_000))).status).toBe(413);
    expect((await fetch(`${base(b)}/episodes/abc`)).status).toBe(404);
    expect((await fetch(`${base(b)}/episodes/0`)).status).toBe(404);
    expect((await fetch(`${base(b)}/episodes/..%2Fprogram`)).status).toBe(404);
    expect((await fetch(`${base(b)}/episodes/7`)).status).toBe(404);
  });

  it('a version survives a restart of the bridge', async () => {
    const first = await start();
    await put(first, 3, episode(3));
    await first.close();
    bridges.pop();
    const second = await start();
    const list = (await (await fetch(`${base(second)}/episodes`)).json()) as {
      episodes: { number: number }[];
    };
    expect(list.episodes.map((e) => e.number)).toEqual([3]);
  });

  it('lists a damaged file as a problem and ignores files that are not episodes', async () => {
    const b = await start();
    await put(b, 1, episode(1));
    const folder = path.join(dir, 'state', 'episodes');
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, 'episode-002.json'), '{ broken');
    await writeFile(path.join(folder, 'notes.txt'), 'hello');
    const list = (await (await fetch(`${base(b)}/episodes`)).json()) as {
      episodes: { number: number }[];
      problems: string[];
    };
    expect(list.episodes.map((e) => e.number)).toEqual([1]);
    expect(list.problems).toEqual([expect.stringContaining('episode-002.json')]);
  });

  it('wants the token when one is set, and then allows other pages to call it', async () => {
    const b = await start('s3cret');
    expect((await fetch(`${base(b)}/episodes`)).status).toBe(401);
    expect((await put(b, 1, episode(1))).status).toBe(401);
    expect((await put(b, 1, episode(1), '?token=wrong')).status).toBe(401);
    const ok = await put(b, 1, episode(1), '?token=s3cret');
    expect(ok.status).toBe(201);
    expect(ok.headers.get('access-control-allow-origin')).toBe('*');
    const preflight = await fetch(`${base(b)}/episodes/1`, { method: 'OPTIONS' });
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get('access-control-allow-methods')).toContain('PUT');
  });

  it('with no token, answers no cross-origin calls', async () => {
    const b = await start();
    const res = await fetch(`${base(b)}/episodes`);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('only GET and PUT are allowed', async () => {
    const b = await start();
    expect((await fetch(`${base(b)}/episodes/1`, { method: 'DELETE' })).status).toBe(405);
    expect((await fetch(`${base(b)}/episodes`, { method: 'POST', body: '{}' })).status).toBe(405);
  });
});
