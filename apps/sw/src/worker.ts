// The offline logic of the service worker, with the browser's caches and fetch passed in so it can
// be tested in Node. sw.ts wires it to the real events.
//
// What is cached, and why:
//  - The app shell (pages, scripts, styles, fonts, theme) is cached at install and served
//    cache-first. It only changes with a new build, which gets a new cache.
//  - Data (snapshot, season data, latest.json) is network-first with a short timeout, falling back
//    to the last copy. Online, a new week appears at once. Offline, the last week still opens.
//  - Logos are served from the cache and refreshed in the background.
//  - The bridge is never touched: /bridge and /health always go to the network.
//
// An updated worker waits until every page using the old one is closed, because swapping the
// cache under an output page that is on air is a risk worth avoiding. Reload to update.

export const SHELL_PREFIX = 'xp-shell-';
export const DATA_CACHE = 'xp-data';

export type Strategy = 'network-only' | 'cache-first' | 'network-first' | 'stale-while-revalidate';

/** The path of a URL relative to the site root, which is the worker's scope. */
export function relativePath(url: URL, scope: string): string {
  const base = new URL(scope).pathname;
  return url.pathname.startsWith(base) ? url.pathname.slice(base.length) : url.pathname;
}

export function classify(url: URL, scope: string): Strategy {
  const rel = relativePath(url, scope);
  if (rel === 'bridge' || rel.startsWith('bridge/') || rel === 'health') return 'network-only';
  if (rel.startsWith('data/'))
    return rel.endsWith('.json') ? 'network-first' : 'stale-while-revalidate';
  return 'cache-first';
}

/** A page is cached without its query string, so ?mode=green and ?bridge=auto share one entry. */
export function shellKey(url: URL): string {
  return `${url.origin}${url.pathname}`;
}

export interface WorkerEnv {
  caches: CacheStorage;
  fetch: typeof fetch;
  /** The worker's scope URL, such as https://host/site/. */
  scope: string;
  /** Files of this build, as paths from the site root. */
  precache: readonly string[];
  /** Changes with every build. */
  version: string;
  /** How long to wait for the network before using the last copy of data. Default 4000. */
  networkTimeoutMs?: number;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export function createWorker(env: WorkerEnv) {
  const shellName = `${SHELL_PREFIX}${env.version}`;
  const timeout = env.networkTimeoutMs ?? 4000;
  const abs = (rel: string) => new URL(rel, env.scope).href;

  /** Every file of the build, and the directory form of each page: /control/ and /control/index.html. */
  function shellUrls(): string[] {
    const urls = new Set<string>();
    for (const rel of env.precache) {
      urls.add(abs(rel));
      if (rel.endsWith('index.html')) urls.add(abs(rel.slice(0, -'index.html'.length)));
    }
    return [...urls];
  }

  async function install(): Promise<void> {
    const cache = await env.caches.open(shellName);
    // `reload` skips the browser's HTTP cache, so a new build is never filled with old files.
    await Promise.all(
      shellUrls().map(async (url) => {
        const response = await env.fetch(new Request(url, { cache: 'reload' }));
        if (!response.ok) throw new Error(`Could not cache ${url}: HTTP ${response.status}`);
        await cache.put(url, response);
      }),
    );
  }

  /** Delete shell caches from older builds. The data cache stays. */
  async function activate(): Promise<void> {
    for (const name of await env.caches.keys()) {
      if (name.startsWith(SHELL_PREFIX) && name !== shellName) await env.caches.delete(name);
    }
  }

  async function cacheFirst(request: Request): Promise<Response> {
    const cache = await env.caches.open(shellName);
    const url = new URL(request.url);
    const hit = await cache.match(shellKey(url));
    if (hit) return hit;
    return env.fetch(request);
  }

  async function networkFirst(request: Request): Promise<Response> {
    const cache = await env.caches.open(DATA_CACHE);
    try {
      const response = await withTimeout(env.fetch(request), timeout);
      if (response.ok) {
        await cache.put(request.url, response.clone());
        return response;
      }
      // A missing file online is not a reason to hide an older copy.
      return (await cache.match(request.url)) ?? response;
    } catch (error) {
      const hit = await cache.match(request.url);
      if (hit) return hit;
      throw error;
    }
  }

  async function staleWhileRevalidate(request: Request): Promise<Response> {
    const cache = await env.caches.open(DATA_CACHE);
    const hit = await cache.match(request.url);
    const refresh = env.fetch(request).then(async (response) => {
      if (response.ok) await cache.put(request.url, response.clone());
      return response;
    });
    if (hit) {
      refresh.catch(() => {});
      return hit;
    }
    return refresh;
  }

  /** Returns a response for a request this worker handles, or null to leave it to the browser. */
  function handleFetch(request: Request): Promise<Response> | null {
    if (request.method !== 'GET') return null;
    const url = new URL(request.url);
    if (url.origin !== new URL(env.scope).origin) return null;
    if (!url.pathname.startsWith(new URL(env.scope).pathname)) return null;
    switch (classify(url, env.scope)) {
      case 'network-only':
        return null;
      case 'network-first':
        return networkFirst(request);
      case 'stale-while-revalidate':
        return staleWhileRevalidate(request);
      case 'cache-first':
        return cacheFirst(request);
    }
  }

  /** The app asks the worker to fetch and keep data it will need offline. Only data/ is allowed. */
  async function warm(urls: readonly string[]): Promise<number> {
    const cache = await env.caches.open(DATA_CACHE);
    let kept = 0;
    for (const raw of urls) {
      let url: URL;
      try {
        url = new URL(raw, env.scope);
      } catch {
        continue;
      }
      if (url.origin !== new URL(env.scope).origin) continue;
      if (relativePath(url, env.scope).startsWith('data/') === false) continue;
      try {
        const response = await env.fetch(url.href);
        if (response.ok) {
          await cache.put(url.href, response);
          kept++;
        }
      } catch {
        // Offline or missing: the next visit tries again.
      }
    }
    return kept;
  }

  return { install, activate, handleFetch, warm, shellName };
}
