import { Manifest, RunStatus, SeasonData, Snapshot } from '@extra-point/schema';
import { z } from 'zod';

// Loads what the control app shows: the latest snapshot, the season data it was built against, and
// how the last weekly run went. Everything is plain files from the data folder, so the same code
// reads them from Pages, from the bridge's folder and from the service worker cache.

export class DataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DataError';
  }
}

export interface LoadedData {
  manifest: Manifest;
  season: SeasonData;
  snapshot: Snapshot;
  /** null when the file is missing, which is normal before the first scheduled run. */
  lastRun: RunStatus | null;
  /** IANA zone for dates and times on graphics. */
  timezone: string;
  /** True for the built-in sample data. Never to be mistaken for a real week. */
  demo: boolean;
  /** Every data file this app read. The service worker keeps them for offline use. */
  urls: string[];
}

export interface LoadOptions {
  /** Folder URL of the data, relative to the page or absolute. */
  dataBase: string;
  /** Used for the timezone. Optional: the browser's own zone is the fallback. */
  configUrl?: string;
  fetchImpl?: typeof fetch;
  /** Resolves relative URLs. Defaults to the page's own address. */
  pageUrl?: string;
}

async function getJson<S extends z.ZodType>(
  fetchImpl: typeof fetch,
  url: string,
  schema: S,
  what: string,
): Promise<z.infer<S>> {
  let response: Response;
  try {
    response = await fetchImpl(url);
  } catch {
    throw new DataError(`Could not reach ${what}. Check the network, or the bridge's data folder.`);
  }
  if (!response.ok) throw new DataError(`${what} is missing (HTTP ${response.status}).`);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new DataError(`${what} is not valid JSON.`);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new DataError(
      `${what} is not in the expected format: ${parsed.error.message.slice(0, 200)}`,
    );
  }
  return parsed.data;
}

export const isDemo = (snapshot: Snapshot): boolean =>
  snapshot.meta.sources.some((s) => s.name === 'fixture') ||
  snapshot.meta.seasonDataVersion.endsWith('-fixture');

export async function loadData(options: LoadOptions): Promise<LoadedData> {
  const fetchImpl = options.fetchImpl ?? fetch.bind(globalThis);
  const page =
    options.pageUrl ?? (typeof location === 'undefined' ? 'http://localhost/' : location.href);
  const base = new URL(
    options.dataBase.endsWith('/') ? options.dataBase : `${options.dataBase}/`,
    page,
  );
  const at = (path: string) => new URL(path, base).href;

  const latestUrl = at('latest.json');
  const manifest = await getJson(
    fetchImpl,
    latestUrl,
    Manifest,
    'The latest-data pointer (data/latest.json). The weekly pull may not have run yet',
  );
  const snapshotUrl = at(manifest.snapshot);
  const seasonUrl = at(manifest.seasonData);
  const [snapshot, season] = await Promise.all([
    getJson(fetchImpl, snapshotUrl, Snapshot, `The snapshot ${manifest.snapshot}`),
    getJson(fetchImpl, seasonUrl, SeasonData, `The season data ${manifest.seasonData}`),
  ]);
  if (snapshot.meta.seasonDataVersion !== season.meta.version) {
    // Not fatal: a snapshot against an older season file still draws. The operator is told.
    console.warn(
      `Snapshot was built against season data ${snapshot.meta.seasonDataVersion}, ` +
        `but ${season.meta.version} is loaded.`,
    );
  }

  const lastRunUrl = at('last-run.json');
  let lastRun: RunStatus | null = null;
  try {
    lastRun = await getJson(fetchImpl, lastRunUrl, RunStatus, 'The last-run status');
  } catch {
    // Absent until the first scheduled run. The snapshot is still good.
  }

  let timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const urls = [latestUrl, snapshotUrl, seasonUrl, lastRunUrl];
  if (options.configUrl) {
    try {
      const config = await getJson(
        fetchImpl,
        new URL(options.configUrl, page).href,
        z.object({ timezone: z.string().min(1) }),
        'The show configuration',
      );
      timezone = config.timezone;
    } catch {
      // The browser's own zone is a fine default.
    }
  }

  return { manifest, season, snapshot, lastRun, timezone, demo: isDemo(snapshot), urls };
}

/** Every logo file the season data names, as URLs the page and the output can both load. */
export function logoUrls(season: SeasonData, assetUrl: (path: string) => string): string[] {
  const urls = new Set<string>();
  for (const team of Object.values(season.teams)) {
    for (const path of [
      team.logos.primary,
      team.logos.onDark,
      team.logos.onLight,
      team.logos.onColor,
    ]) {
      if (path) urls.add(assetUrl(path));
    }
  }
  return [...urls];
}
