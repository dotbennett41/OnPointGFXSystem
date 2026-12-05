import { execFileSync } from 'node:child_process';

// The site tests run against the built site, so build it once before any test. Always with the
// sample data, so the tests behave the same on a machine that also has real data.
export default function setup(): void {
  execFileSync('node', ['scripts/build-site.ts', '--demo'], { stdio: 'inherit' });
}
