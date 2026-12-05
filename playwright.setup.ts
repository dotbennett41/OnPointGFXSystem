import { execFileSync } from 'node:child_process';

// The site tests run against the built site, so build it once before any test.
export default function setup(): void {
  execFileSync('node', ['scripts/build-site.ts', '--demo-if-missing'], { stdio: 'inherit' });
}
