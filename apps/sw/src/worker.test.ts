import { describe, expect, it, vi } from 'vitest';
import { DATA_CACHE, classify, createWorker, relativePath, shellKey } from './worker.ts';

const SCOPE = 'https://host.test/site/';
const u = (path: string) => new URL(path, SCOPE);

// A cache that remembers by URL, like the real one for plain GET requests.
class FakeCache {
  entries = new Map<string, Response>();
  async put(key: string | Request, response: Response) {
    this.entries.set(typeof key === 'string' ? key : key.url, response.clone());
  }
  async match(key: string | Request) {
    return this.entries.get(typeof key === 'string' ? key : key.url)?.clone();
  }
}
class FakeCacheStorage {
  stores = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache());
    return this.stores.get(name) as FakeCache;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
}

/** A site that can be switched offline. Serves its files' own path as the body. */
function makeSite(files: Record<string, string>) {
  let online = true;
  const requested: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    requested.push(url.pathname);
    if (!online) throw new TypeError('Failed to fetch');
    const key = url.pathname.replace('/site/', '');
    const body = files[key] ?? files[key.endsWith('/') ? `${key}index.html` : key];
    return body === undefined ? new Response('', { status: 404 }) : new Response(body);
  });
  return {
    fetchImpl: fetchImpl as unknown as typeof fetch,
    files,
    requested,
    setOnline: (v: boolean) => (online = v),
  };
}

function setup(over: { version?: string; files?: Record<string, string> } = {}) {
  const files = over.files ?? {
    'control/index.html': '<control v1>',
    'output/index.html': '<output v1>',
    'assets/app-1.js': 'js',
    'data/latest.json': '{"week":"w1"}',
    'data/assets/logos/wku.png': 'logo',
  };
  const site = makeSite(files);
  const storage = new FakeCacheStorage();
  const worker = createWorker({
    caches: storage as unknown as CacheStorage,
    fetch: site.fetchImpl,
    scope: SCOPE,
    precache: ['control/index.html', 'output/index.html', 'assets/app-1.js'],
    version: over.version ?? 'v1',
    networkTimeoutMs: 50,
  });
  const get = (path: string) => worker.handleFetch(new Request(u(path).href));
  return { site, storage, worker, get };
}

describe('classify', () => {
  it('sends the bridge to the network, data to the data rules, and the rest to the cache', () => {
    expect(classify(u('bridge?role=output'), SCOPE)).toBe('network-only');
    expect(classify(u('health'), SCOPE)).toBe('network-only');
    expect(classify(u('data/latest.json'), SCOPE)).toBe('network-first');
    expect(classify(u('data/snapshots/2026-W49.json'), SCOPE)).toBe('network-first');
    expect(classify(u('data/assets/logos/wku.png'), SCOPE)).toBe('stale-while-revalidate');
    expect(classify(u('control/'), SCOPE)).toBe('cache-first');
    expect(classify(u('themes/studio-gray/fonts/a.woff2'), SCOPE)).toBe('cache-first');
  });
  it('works from a site root and from a subfolder', () => {
    expect(relativePath(new URL('https://h.test/data/x.json'), 'https://h.test/')).toBe(
      'data/x.json',
    );
    expect(relativePath(u('data/x.json'), SCOPE)).toBe('data/x.json');
  });
  it('caches a page without its query string', () => {
    expect(shellKey(u('output/?mode=green&bridge=auto'))).toBe('https://host.test/site/output/');
  });
});

describe('install and the shell', () => {
  it('caches every file, and the directory form of each page, then works offline', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    site.setOnline(false);
    for (const path of ['control/', 'control/index.html', 'output/', 'assets/app-1.js']) {
      const response = await get(path);
      expect(response, path).not.toBeNull();
      expect((await response?.text()) ?? '').not.toBe('');
    }
    // A page with query parameters, as OBS opens it, comes from the same entry.
    expect(await (await get('output/?mode=key&bridge=auto'))?.text()).toBe('<output v1>');
  });

  it('fails the install, and so keeps the old worker, if any file is missing', async () => {
    const { worker, site } = setup();
    delete site.files['assets/app-1.js'];
    await expect(worker.install()).rejects.toThrow(/app-1\.js/);
  });

  it('fetches past the browser cache so a build is never filled with old files', async () => {
    const { worker, site } = setup();
    await worker.install();
    const calls = (site.fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls as [Request][];
    expect(calls.every(([r]) => r.cache === 'reload')).toBe(true);
  });

  it('drops caches of older builds on activate and keeps the data cache', async () => {
    const { storage, worker } = setup({ version: 'v2' });
    await storage.open('xp-shell-v1');
    await storage.open(DATA_CACHE);
    await storage.open('other-site-cache');
    await worker.install();
    await worker.activate();
    expect(await storage.keys()).toEqual(
      expect.arrayContaining(['xp-shell-v2', DATA_CACHE, 'other-site-cache']),
    );
    expect(await storage.keys()).not.toContain('xp-shell-v1');
  });
});

describe('data', () => {
  it('is fresh online and falls back to the last copy offline', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    expect(await (await get('data/latest.json'))?.text()).toBe('{"week":"w1"}');
    site.files['data/latest.json'] = '{"week":"w2"}';
    expect(await (await get('data/latest.json'))?.text()).toBe('{"week":"w2"}');
    site.setOnline(false);
    expect(await (await get('data/latest.json'))?.text()).toBe('{"week":"w2"}');
  });

  it('uses the last copy when the network hangs, instead of waiting', async () => {
    const storage = new FakeCacheStorage();
    await (await storage.open(DATA_CACHE)).put(u('data/latest.json').href, new Response('old'));
    const worker = createWorker({
      caches: storage as unknown as CacheStorage,
      fetch: (() => new Promise(() => {})) as unknown as typeof fetch,
      scope: SCOPE,
      precache: [],
      version: 'v',
      networkTimeoutMs: 20,
    });
    const response = await worker.handleFetch(new Request(u('data/latest.json').href));
    expect(await response?.text()).toBe('old');
  });

  it('throws, rather than inventing data, when offline with nothing saved', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    site.setOnline(false);
    await expect(get('data/latest.json')).rejects.toThrow();
  });

  it('keeps an older copy when the file is gone online', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    await get('data/latest.json');
    delete site.files['data/latest.json'];
    expect(await (await get('data/latest.json'))?.text()).toBe('{"week":"w1"}');
  });

  it('serves a logo from the cache and refreshes it in the background', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    expect(await (await get('data/assets/logos/wku.png'))?.text()).toBe('logo');
    site.files['data/assets/logos/wku.png'] = 'new logo';
    expect(await (await get('data/assets/logos/wku.png'))?.text()).toBe('logo');
    await new Promise((r) => setTimeout(r, 0));
    expect(await (await get('data/assets/logos/wku.png'))?.text()).toBe('new logo');
    site.setOnline(false);
    expect(await (await get('data/assets/logos/wku.png'))?.text()).toBe('new logo');
  });
});

describe('what it leaves alone', () => {
  it('never handles the bridge, a POST, or another origin', async () => {
    const { worker } = setup();
    expect(worker.handleFetch(new Request(u('bridge?role=control').href))).toBeNull();
    expect(worker.handleFetch(new Request(u('health').href))).toBeNull();
    expect(
      worker.handleFetch(new Request(u('data/latest.json').href, { method: 'POST' })),
    ).toBeNull();
    expect(worker.handleFetch(new Request('https://elsewhere.test/site/control/'))).toBeNull();
    expect(worker.handleFetch(new Request('https://host.test/other/control/'))).toBeNull();
  });
});

describe('warm', () => {
  it('keeps only data files from this site, and survives a failure', async () => {
    const { worker, get, site } = setup();
    await worker.install();
    const kept = await worker.warm([
      'data/latest.json',
      'data/missing.json',
      'control/index.html',
      'https://evil.test/data/x.json',
      'not a url \u0000',
    ]);
    expect(kept).toBe(1);
    expect(site.requested).not.toContain('/data/x.json');
    site.setOnline(false);
    expect(await (await get('data/latest.json'))?.text()).toBe('{"week":"w1"}');
  });
});
