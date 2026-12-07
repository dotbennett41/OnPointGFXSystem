// The files a graphic loads, and whether this browser already has them for offline use. A logo that
// is not cached draws as its abbreviation when the network is down, so a producer should know
// before the show, not during it.

/** Every URL in a graphic's data that points at a file (a logo, a photo), not at a data: URL. */
export function assetsOf(data: unknown): string[] {
  const found = new Set<string>();
  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      if (
        /^(\.\.?\/|\/|https?:\/\/)/.test(node) &&
        /\.(png|svg|webp|jpe?g|gif)(\?.*)?$/i.test(node)
      )
        found.add(node);
    } else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') Object.values(node).forEach(walk);
  };
  walk(data);
  return [...found];
}

export interface CacheStatus {
  total: number;
  /** URLs not in the cache. */
  missing: string[];
}

/** `isCached` is `caches.match` in the page; a test passes its own. */
export async function cacheStatus(
  urls: readonly string[],
  isCached: (url: string) => Promise<boolean>,
  base: string,
): Promise<CacheStatus> {
  const missing: string[] = [];
  for (const url of urls) {
    const absolute = new URL(url, base).href;
    if (!(await isCached(absolute))) missing.push(url);
  }
  return { total: urls.length, missing };
}
