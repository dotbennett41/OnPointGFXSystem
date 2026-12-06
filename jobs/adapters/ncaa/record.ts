// Records raw ncaa-api responses into fixtures/ncaa/. Run by hand, never by tests or CI:
//   NODE_USE_ENV_PROXY=1 node jobs/adapters/ncaa/record.ts
// Review the diff before committing. Keeps only the conferences the tests read.
import { mkdir, writeFile } from 'node:fs/promises';
import { buildUserAgent, createClient } from '../shared/http.ts';
import { ncaaBase, ncaaStandingsUrl } from './endpoints.ts';

const OUT = new URL('../../../fixtures/ncaa/', import.meta.url);
const client = createClient({
  userAgent: buildUserAgent(process.env['CONTACT_EMAIL']),
  cacheDir: null,
});

const STANDINGS: [string, string][] = [
  ['standings-basketball-men-d1.json', 'basketball-men/d1'],
  ['standings-basketball-women-d1.json', 'basketball-women/d1'],
  ['standings-football-fbs.json', 'football/fbs'],
];
// Conferences kept in each fixture: ours, and one more so a wrong pick would show.
const KEEP = new Set(['CUSA', 'Sun Belt']);

await mkdir(OUT, { recursive: true });
for (const [name, path] of STANDINGS) {
  const full = (await client.getJson(ncaaStandingsUrl(ncaaBase(), path))) as {
    data: { conference: string }[];
  };
  const kept = { ...full, data: full.data.filter((d) => KEEP.has(d.conference)) };
  await writeFile(new URL(name, OUT), `${JSON.stringify(kept, null, 1)}\n`);
  console.log(`recorded ${name} (${kept.data.length} of ${full.data.length} conferences)`);
}
