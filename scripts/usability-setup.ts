// Prepares a practice site for the Phase 4 usability run (docs/phase-4-usability.md):
//
//   node scripts/usability-setup.ts
//   node apps/bridge/src/main.ts --root dist/usability --state usability-state
//
// It builds the site with the sample data into dist/usability and puts two mistakes in the data for
// the person to find and fix: a misspelled player and a misspelled school. Both are named in the
// observer's sheet. Nothing real is touched.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const out = path.resolve('dist/usability');
execFileSync('node', ['scripts/build-site.ts', '--demo', '--out', 'dist/usability'], {
  stdio: 'inherit',
});

const file = path.join(out, 'data', 'season', '2026-27.json');
const season = JSON.parse(readFileSync(file, 'utf8'));
season.players['wku-mbb-0012'].displayName = 'Markus Hail';
season.teams['liberty'].school = 'Libertty';
writeFileSync(file, JSON.stringify(season));

console.log('\nTwo mistakes are in the practice data:');
console.log('  the player "Markus Hail" should be "Marcus Hale"');
console.log('  the school "Libertty" should be "Liberty"');
console.log('\nStart the bridge with:');
console.log('  node apps/bridge/src/main.ts --root dist/usability --state usability-state');
