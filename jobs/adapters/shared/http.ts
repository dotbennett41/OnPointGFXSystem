import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// A polite HTTP client for every adapter: at most 2 requests per second per host,
// an identifying User-Agent, retries with backoff, and an on-disk cache so a rerun
// the same morning does not refetch. Nothing here knows about any one source.

export interface ClientOptions {
  userAgent: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Minimum gap between requests to one host. 500 means 2 requests per second. */
  minIntervalMs?: number;
  retries?: number;
  backoffMs?: number;
  /** Where cached responses live. null turns the cache off. */
  cacheDir?: string | null;
  cacheTtlMs?: number;
}

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  constructor(status: number, url: string) {
    super(`HTTP ${status} from ${url}`);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

export interface Client {
  getJson(url: string): Promise<unknown>;
  getBytes(url: string): Promise<Uint8Array>;
}

export function buildUserAgent(contact: string | undefined): string {
  const base = 'ExtraPointGraphics/0.1 (student sports graphics for a campus show';
  return contact ? `${base}; contact: ${contact})` : `${base})`;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createClient(options: ClientOptions): Client {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? Date.now;
  const minInterval = options.minIntervalMs ?? 500;
  const retries = options.retries ?? 3;
  const backoff = options.backoffMs ?? 1000;
  const cacheDir = options.cacheDir ?? null;
  const cacheTtl = options.cacheTtlMs ?? 6 * 60 * 60 * 1000;

  // Next time each host may be called. A slot is reserved before waiting, so
  // concurrent callers queue up instead of bursting.
  const nextSlot = new Map<string, number>();

  async function throttle(host: string): Promise<void> {
    const start = Math.max(now(), nextSlot.get(host) ?? 0);
    nextSlot.set(host, start + minInterval);
    const wait = start - now();
    if (wait > 0) await sleep(wait);
  }

  function cachePath(url: string): string | null {
    if (!cacheDir) return null;
    return path.join(cacheDir, `${createHash('sha1').update(url).digest('hex')}.json`);
  }

  async function readCache(url: string): Promise<unknown | undefined> {
    const file = cachePath(url);
    if (!file) return undefined;
    try {
      const info = await stat(file);
      if (now() - info.mtimeMs > cacheTtl) return undefined;
      return JSON.parse(await readFile(file, 'utf8'));
    } catch {
      return undefined;
    }
  }

  async function writeCache(url: string, text: string): Promise<void> {
    const file = cachePath(url);
    if (!file || !cacheDir) return;
    await mkdir(cacheDir, { recursive: true });
    await writeFile(file, text);
  }

  // Server errors, rate limits and network failures are worth retrying. Other 4xx are not.
  function retryable(error: unknown): boolean {
    if (error instanceof HttpError) return error.status === 429 || error.status >= 500;
    return true;
  }

  async function withRetries<T>(
    url: string,
    accept: string,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        await throttle(new URL(url).host);
        const response = await fetchImpl(url, {
          headers: { 'User-Agent': options.userAgent, Accept: accept },
        });
        if (!response.ok) {
          const error = new HttpError(response.status, url);
          const retryAfter = Number(response.headers.get('retry-after'));
          if (retryAfter > 0) (error as { retryAfterMs?: number }).retryAfterMs = retryAfter * 1000;
          throw error;
        }
        return await read(response);
      } catch (error) {
        lastError = error;
        if (!retryable(error) || attempt === retries) break;
        const hinted = (error as { retryAfterMs?: number }).retryAfterMs;
        await sleep(hinted ?? backoff * 2 ** attempt);
      }
    }
    throw lastError;
  }

  return {
    async getJson(url: string): Promise<unknown> {
      const cached = await readCache(url);
      if (cached !== undefined) return cached;
      const text = await withRetries(url, 'application/json', (r) => r.text());
      const parsed: unknown = JSON.parse(text);
      await writeCache(url, text);
      return parsed;
    },

    // Binary downloads such as logos. Not cached here: the file on disk is the cache.
    async getBytes(url: string): Promise<Uint8Array> {
      return withRetries(url, '*/*', async (r) => new Uint8Array(await r.arrayBuffer()));
    },
  };
}
