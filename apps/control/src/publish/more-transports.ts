import {
  EpisodeError,
  parseEpisode,
  serializeEpisode,
  type Episode,
  type EpisodeInfo,
} from './episode.ts';
import {
  EpisodeExists,
  folderTransport,
  type EpisodeDir,
  type EpisodeTransport,
  type Listing,
} from './transport.ts';

// The bridge as a transport, a fallback that tries transports in order, and the choice of which are
// available on this page.

export interface BridgeTransportOptions {
  /** The bridge's http(s) address with no path, for example "http://192.168.1.20:8787". */
  base: string;
  token?: string | null;
  fetchImpl?: typeof fetch;
}

/** The http address of the bridge for the page's `bridge` parameter, or null for no bridge. */
export function bridgeHttpBase(params: URLSearchParams, page: { origin: string }): string | null {
  const wanted = params.get('bridge');
  if (!wanted) return null;
  if (wanted === 'auto') return page.origin;
  if (/^wss?:\/\//.test(wanted)) {
    const url = new URL(wanted.replace(/^ws/, 'http'));
    return url.origin;
  }
  return null;
}

export function bridgeTransport(options: BridgeTransportOptions): EpisodeTransport {
  const doFetch = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const where = new URL(options.base).host;
  const label = `Bridge ${where}`;
  const address = (path: string) => {
    const url = new URL(`/episodes${path}`, options.base);
    if (options.token) url.searchParams.set('token', options.token);
    return url.href;
  };
  const call = async (path: string, init?: RequestInit): Promise<Response> => {
    try {
      return await doFetch(address(path), init);
    } catch {
      throw new EpisodeError(`Cannot reach the bridge at ${where}. Is it running?`);
    }
  };
  const fail = async (res: Response): Promise<never> => {
    if (res.status === 401) throw new EpisodeError('The bridge refused the token.');
    let detail = '';
    try {
      detail = ((await res.json()) as { error?: string }).error ?? '';
    } catch {
      // No readable reason: the status is enough.
    }
    throw new EpisodeError(detail || `The bridge answered ${res.status}.`);
  };
  return {
    kind: 'bridge',
    label,
    async list(): Promise<Listing> {
      const res = await call('');
      if (!res.ok) return fail(res);
      const body = (await res.json()) as { episodes?: EpisodeInfo[]; problems?: string[] };
      return { episodes: body.episodes ?? [], problems: body.problems ?? [] };
    },
    async read(number) {
      const res = await call(`/${number}`);
      if (res.status === 404) throw new EpisodeError(`Version ${number} is not on the bridge.`);
      if (!res.ok) return fail(res);
      return parseEpisode(await res.text());
    },
    async write(episode: Episode) {
      const res = await call(`/${episode.number}`, {
        method: 'PUT',
        body: serializeEpisode(episode),
      });
      if (res.status === 409) throw new EpisodeExists(episode.number);
      if (!res.ok) return fail(res);
      return { label };
    },
  };
}

/**
 * Tries each transport in order. Listing asks them all and merges (the first one that has a version
 * number decides what it is). Reading takes the first that has it. Writing uses the first that
 * works, and a version that already exists anywhere stops it, because that number is taken.
 */
export function fallbackTransport(transports: EpisodeTransport[]): EpisodeTransport {
  const label = transports.map((t) => t.label).join(', then ');
  return {
    kind: 'combined',
    label,
    async list() {
      const settled = await Promise.allSettled(transports.map((t) => t.list()));
      const episodes = new Map<number, EpisodeInfo>();
      const problems: string[] = [];
      let reached = 0;
      settled.forEach((result, i) => {
        const name = transports[i]!.label;
        if (result.status === 'rejected') {
          problems.push(`${name}: ${(result.reason as Error).message}`);
          return;
        }
        reached += 1;
        for (const e of result.value.episodes)
          if (!episodes.has(e.number)) episodes.set(e.number, e);
        problems.push(...result.value.problems);
      });
      if (reached === 0) throw new EpisodeError(problems.join(' '));
      return { episodes: [...episodes.values()].sort((a, b) => b.number - a.number), problems };
    },
    async read(number) {
      const errors: string[] = [];
      for (const t of transports) {
        try {
          return await t.read(number);
        } catch (error) {
          errors.push(`${t.label}: ${(error as Error).message}`);
        }
      }
      throw new EpisodeError(errors.join(' '));
    },
    async write(episode) {
      const errors: string[] = [];
      for (const t of transports) {
        try {
          return await t.write(episode);
        } catch (error) {
          if (error instanceof EpisodeExists) throw error;
          errors.push(`${t.label}: ${(error as Error).message}`);
        }
      }
      throw new EpisodeError(errors.join(' '));
    },
  };
}

export interface TransportChoices {
  /** The shared folder, when the state is kept in one. */
  dir: EpisodeDir | null;
  params: URLSearchParams;
  page: { origin: string };
  fetchImpl?: typeof fetch;
}

/** The transports this page can use, in the order they are tried: shared folder, then bridge. */
export function chooseTransport(choices: TransportChoices): EpisodeTransport | null {
  const found: EpisodeTransport[] = [];
  if (choices.dir) found.push(folderTransport(choices.dir));
  const base = bridgeHttpBase(choices.params, choices.page);
  if (base)
    found.push(
      bridgeTransport({
        base,
        token: choices.params.get('token'),
        ...(choices.fetchImpl ? { fetchImpl: choices.fetchImpl } : {}),
      }),
    );
  if (found.length === 0) return null;
  return found.length === 1 ? found[0]! : fallbackTransport(found);
}
