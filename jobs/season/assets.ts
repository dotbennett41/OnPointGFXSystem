import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Client } from '../adapters/shared/http.ts';
import { readJsonFile, writeJsonFile } from '../shared/files.ts';

// assets/manifest.json remembers where each file came from and its hash, so a rerun
// downloads only files that are new or changed.
export type AssetManifest = Record<string, { url: string; version: string | null; sha256: string }>;

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

export async function loadManifest(root: string): Promise<AssetManifest> {
  const raw = await readJsonFile(path.join(root, 'manifest.json'));
  return (raw ?? {}) as AssetManifest;
}

export function saveManifest(root: string, manifest: AssetManifest): Promise<void> {
  return writeJsonFile(path.join(root, 'manifest.json'), manifest);
}

// `version` is a change marker from the source, such as ESPN's logo lastUpdated, because the
// same URL can serve a new image.
export async function downloadAsset(options: {
  client: Client;
  url: string;
  version: string | null;
  relPath: string;
  root: string;
  manifest: AssetManifest;
}): Promise<'downloaded' | 'unchanged'> {
  const { client, url, version, relPath, root, manifest } = options;
  const file = path.join(root, relPath);
  const known = manifest[relPath];
  if (known && known.url === url && known.version === version) {
    try {
      // Trust the manifest only if the file on disk still matches its hash.
      if (sha256(await readFile(file)) === known.sha256) return 'unchanged';
    } catch {
      // Missing file: download it again.
    }
  }
  const bytes = await client.getBytes(url);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  manifest[relPath] = { url, version, sha256: sha256(bytes) };
  return 'downloaded';
}
