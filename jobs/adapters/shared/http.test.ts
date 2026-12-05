import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { HttpError, buildUserAgent, createClient } from './http.ts';

const json = (body: unknown, init?: ResponseInit) => new Response(JSON.stringify(body), init);

// A fake clock: sleeping moves time forward and records the wait.
function fakeClock() {
  let t = 1_000_000;
  const waits: number[] = [];
  return {
    now: () => t,
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
    waits,
  };
}

describe('createClient', () => {
  it('sends the identifying User-Agent', async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () => json({ ok: true }));
    const client = createClient({ userAgent: 'TestAgent/1', fetchImpl, cacheDir: null });
    await client.getJson('https://example.com/a');
    const init = fetchImpl.mock.calls[0]?.[1];
    expect((init?.headers as Record<string, string>)['User-Agent']).toBe('TestAgent/1');
  });

  it('spaces requests to one host by the minimum interval, and not across hosts', async () => {
    const clock = fakeClock();
    const client = createClient({
      userAgent: 'T',
      fetchImpl: async () => json({}),
      cacheDir: null,
      ...clock,
      minIntervalMs: 500,
    });
    await client.getJson('https://a.example/1');
    await client.getJson('https://b.example/1');
    expect(clock.waits).toEqual([]);
    await client.getJson('https://a.example/2');
    expect(clock.waits).toEqual([500]);
  });

  it('retries server errors with growing backoff, then succeeds', async () => {
    const clock = fakeClock();
    const responses = [
      new Response('', { status: 500 }),
      new Response('', { status: 503 }),
      json({ n: 1 }),
    ];
    const fetchImpl = vi.fn(async () => responses.shift() as Response);
    const client = createClient({
      userAgent: 'T',
      fetchImpl,
      cacheDir: null,
      ...clock,
      minIntervalMs: 0,
      backoffMs: 1000,
    });
    await expect(client.getJson('https://example.com/x')).resolves.toEqual({ n: 1 });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(clock.waits).toEqual([1000, 2000]);
  });

  it('gives up after the retry limit and throws the last error', async () => {
    const clock = fakeClock();
    const fetchImpl = vi.fn(async () => new Response('', { status: 500 }));
    const client = createClient({
      userAgent: 'T',
      fetchImpl,
      cacheDir: null,
      ...clock,
      minIntervalMs: 0,
      retries: 2,
    });
    await expect(client.getJson('https://example.com/x')).rejects.toBeInstanceOf(HttpError);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 404 }));
    const client = createClient({
      userAgent: 'T',
      fetchImpl,
      cacheDir: null,
      sleep: async () => {},
      minIntervalMs: 0,
    });
    await expect(client.getJson('https://example.com/x')).rejects.toMatchObject({ status: 404 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('honors Retry-After on a 429', async () => {
    const clock = fakeClock();
    const responses = [
      new Response('', { status: 429, headers: { 'retry-after': '3' } }),
      json({}),
    ];
    const client = createClient({
      userAgent: 'T',
      fetchImpl: async () => responses.shift() as Response,
      cacheDir: null,
      ...clock,
      minIntervalMs: 0,
    });
    await client.getJson('https://example.com/x');
    expect(clock.waits).toEqual([3000]);
  });

  it('serves a rerun from the cache until it expires', async () => {
    const cacheDir = await mkdtemp(path.join(tmpdir(), 'http-cache-'));
    const fetchImpl = vi.fn(async () => json({ n: 1 }));
    const make = (offsetMs: number) =>
      createClient({
        userAgent: 'T',
        fetchImpl,
        cacheDir,
        cacheTtlMs: 60 * 60 * 1000,
        now: () => Date.now() + offsetMs,
        sleep: async () => {},
        minIntervalMs: 0,
      });
    await make(0).getJson('https://example.com/cached');
    await make(0).getJson('https://example.com/cached');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await make(2 * 60 * 60 * 1000).getJson('https://example.com/cached');
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe('getBytes', () => {
  it('returns the raw bytes, retries a failure, and sends the User-Agent', async () => {
    const responses = [new Response('', { status: 503 }), new Response(new Uint8Array([1, 2, 3]))];
    const fetchImpl = vi.fn<typeof fetch>(async () => responses.shift() as Response);
    const client = createClient({
      userAgent: 'T/1',
      fetchImpl,
      cacheDir: null,
      ...fakeClock(),
      minIntervalMs: 0,
    });
    expect([...(await client.getBytes('https://example.com/a.png'))]).toEqual([1, 2, 3]);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(new Headers(fetchImpl.mock.calls[0]?.[1]?.headers).get('user-agent')).toBe('T/1');
  });
});

describe('buildUserAgent', () => {
  it('includes the contact when given and stays valid without one', () => {
    expect(buildUserAgent('crew@example.org')).toContain('contact: crew@example.org');
    expect(buildUserAgent(undefined)).not.toContain('contact');
  });
});
