import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Sample data for a clean checkout, so `npm start` shows a working control page before the first
// real weekly pull. It is the repository's test fixtures, and the control page labels it as demo
// data wherever it is used. The logos are shapes drawn for tests, not any school's.

const LOGOS: Record<string, string> = {
  wku: 'a.svg',
  liberty: 'b.svg',
  mtsu: 'b.svg',
  latech: 'wide.svg',
};

export async function writeDemoData(repoRoot: string, dataDir: string): Promise<void> {
  const fixtures = path.join(repoRoot, 'fixtures');
  const season = JSON.parse(await readFile(path.join(fixtures, 'season-basic.json'), 'utf8'));
  const snapshot = JSON.parse(await readFile(path.join(fixtures, 'snapshot-basic.json'), 'utf8'));
  const seasonPath = `season/${season.meta.season}.json`;
  const snapshotPath = `snapshots/${snapshot.meta.week}-demo.json`;

  const write = async (rel: string, value: unknown) => {
    const file = path.join(dataDir, rel);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(value, null, 2)}\n`);
  };
  await write(seasonPath, season);
  await write(snapshotPath, snapshot);
  await write('latest.json', {
    schemaVersion: 1,
    generatedAt: snapshot.meta.generatedAt,
    week: snapshot.meta.week,
    snapshot: snapshotPath,
    report: `reports/${snapshot.meta.week}-demo.json`,
    seasonData: seasonPath,
    errors: 0,
    warnings: 0,
  });
  await write('last-run.json', {
    ranAt: snapshot.meta.generatedAt,
    ok: true,
    week: snapshot.meta.week,
    errors: 0,
    warnings: 0,
    message: 'Demo data.',
  });

  await mkdir(path.join(dataDir, 'assets/logos'), { recursive: true });
  for (const [id, file] of Object.entries(LOGOS)) {
    await copyFile(
      path.join(fixtures, 'logos', file),
      path.join(dataDir, 'assets/logos', `${id}.svg`),
    );
  }
}
