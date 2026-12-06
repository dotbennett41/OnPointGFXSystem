import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { writeDemoData } from './demo-data.ts';
import { publishable } from './publish-filter.ts';

// Builds the whole site into dist/site:
//   index.html, control/, output/   the apps
//   themes/, config/                what they load at runtime
//   data/                           the snapshot, season data and logos
//   sw.js                           the service worker, with the list of files to keep offline
//
//   node scripts/build-site.ts [--data DIR] [--out DIR] [--demo-if-missing | --demo]
//
// --data        a data folder (default ./data). The weekly workflow checks the data branch out there.
// --out         where to build (default dist/site)
// --demo-if-missing   use sample data when there is no data folder, so a clean checkout runs.
// --demo        always use sample data, even when a data folder exists. For tests.
//
// The data folder is copied in as it is and is not part of the offline file list: the service
// worker fetches data fresh when online and keeps the last copy.

const root = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : undefined;
};

const site = path.resolve(root, option('--out') ?? 'dist/site');

const exists = (p: string) =>
  stat(p).then(
    () => true,
    () => false,
  );

async function listFiles(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await listFiles(full, base)));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

async function main(): Promise<void> {
  console.log('Building the apps…');
  await build({
    configFile: path.join(root, 'vite.site.config.ts'),
    build: { outDir: site, emptyOutDir: true },
  });

  await cp(path.join(root, 'themes'), path.join(site, 'themes'), { recursive: true });
  await mkdir(path.join(site, 'config'), { recursive: true });
  await cp(path.join(root, 'config/scope.json'), path.join(site, 'config/scope.json'));

  const dataDir = path.resolve(root, option('--data') ?? 'data');
  if (!flag('--demo') && (await exists(path.join(dataDir, 'latest.json')))) {
    await cp(dataDir, path.join(site, 'data'), {
      recursive: true,
      filter: (src) => publishable(dataDir, src),
    });
    console.log(`Data: copied from ${path.relative(root, dataDir) || '.'}`);
  } else if (flag('--demo') || flag('--demo-if-missing')) {
    await writeDemoData(root, path.join(site, 'data'));
    console.log('Data: the sample data is included. It is labeled demo in the app.');
  } else {
    console.log('Data: none included. The control page will say it has no data.');
  }

  // The service worker. Its file list is everything built except itself and the data.
  const files = (await listFiles(site)).filter((f) => f !== 'sw.js' && !f.startsWith('data/'));
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(file);
    hash.update(await readFile(path.join(site, file)));
  }
  const version = hash.digest('hex').slice(0, 12);
  await build({
    configFile: false,
    logLevel: 'warn',
    define: { __PRECACHE__: JSON.stringify(files), __VERSION__: JSON.stringify(version) },
    build: {
      outDir: site,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: {
        entry: path.join(root, 'apps/sw/src/sw.ts'),
        formats: ['iife'],
        name: 'xpWorker',
        fileName: () => 'sw.js',
      },
    },
  });
  console.log(`Service worker: ${files.length} files, build ${version}`);
  console.log(`Site ready in ${path.relative(root, site)}`);
}

main().catch((error: Error) => {
  console.error(error);
  process.exit(1);
});
