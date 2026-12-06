// NCAA.com through henrygd/ncaa-api, which mirrors ncaa.com paths as JSON.
// The weekly workflow starts its own copy and points NCAA_API_URL at it. Without that variable
// the public instance is used, which is rate limited and fine for a few requests by hand.
export const PUBLIC_NCAA_API = 'https://ncaa-api.henrygd.me';

export const ncaaBase = (env: Record<string, string | undefined> = process.env): string =>
  (env['NCAA_API_URL'] ?? PUBLIC_NCAA_API).replace(/\/+$/, '');

/** A sport and division as ncaa.com names them, for example "basketball-men/d1" or "football/fbs". */
export function ncaaStandingsUrl(base: string, path: string): string {
  return `${base}/standings/${path}`;
}
