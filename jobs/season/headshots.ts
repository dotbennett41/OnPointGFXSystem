import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Player } from '@extra-point/schema';
import type { Client } from '../adapters/shared/http.ts';
import { downloadAsset, loadManifest, saveManifest, type AssetManifest } from './assets.ts';
import type { CutoutFn } from './cutout.ts';

// Change this when headshot.py changes how it crops, so every cutout is made again.
export const CUTOUT_VERSION = 'crop-4x3-u2net_human_seg-1';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const extensionOf = (name: string) => /\.(png|jpe?g|webp)(?:\?|$)/i.exec(name)?.[1]?.toLowerCase();

export interface HeadshotResult {
  players: Record<string, Player>;
  downloaded: number;
  cutOut: number;
  unchanged: number;
  warnings: string[];
}

// The cutout for each player given: download the photo if it is new or changed, then crop it
// to 400 x 300 (removing the background if it has one). A photo named in the manual CSV is
// used instead of ESPN's. Nothing is done again for a photo that has not changed, so a second
// run the same day downloads and cuts nothing. One player's failure is a warning, never a
// failed run, and leaves that player with no cutout.
//
// The photos as downloaded are kept in <data>/originals, which is not published with the site.
// The cutouts are in <data>/assets/headshots.
export async function processHeadshots(options: {
  client: Client;
  cutout: CutoutFn;
  players: Readonly<Record<string, Player>>;
  /** The players to make cutouts for. */
  who: readonly Player[];
  /** A photo file name from the manual CSV, by player id. */
  manualFiles: Readonly<Record<string, string>>;
  manualDir: string;
  dataDir: string;
}): Promise<HeadshotResult> {
  const { client, cutout, dataDir } = options;
  const players = { ...options.players };
  const warnings: string[] = [];
  let downloaded = 0;
  let cutOut = 0;
  let unchanged = 0;

  const originalsRoot = path.join(dataDir, 'originals');
  const assetsRoot = path.join(dataDir, 'assets');
  const originals = await loadManifest(originalsRoot);
  const assets: AssetManifest = await loadManifest(assetsRoot);
  await mkdir(path.join(assetsRoot, 'headshots'), { recursive: true });

  for (const player of options.who) {
    const manualFile = options.manualFiles[player.id];
    try {
      // Where the photo is, where it came from, and what marks it as changed.
      let photo: string;
      let origin: string;
      let source: 'espn' | 'manual';
      if (manualFile) {
        photo = path.join(options.manualDir, 'headshots', manualFile);
        origin = `config/manual/headshots/${manualFile}`;
        source = 'manual';
      } else if (player.headshot.source === 'espn' && player.headshot.original) {
        const relPath = `headshots/${player.id}.${extensionOf(player.headshot.original) ?? 'png'}`;
        const result = await downloadAsset({
          client,
          url: player.headshot.original,
          version: null,
          relPath,
          root: originalsRoot,
          manifest: originals,
        });
        if (result === 'downloaded') downloaded++;
        photo = path.join(originalsRoot, relPath);
        origin = player.headshot.original;
        source = 'espn';
      } else {
        continue;
      }

      const photoHash = sha256(
        await readFile(photo).catch(() => {
          throw new Error(`the photo ${origin} is missing`);
        }),
      );
      const key = `headshots/${player.id}.webp`;
      const target = path.join(assetsRoot, key);
      const known = assets[key];
      const upToDate =
        known?.url === `from:${photoHash}` &&
        known.version === CUTOUT_VERSION &&
        (await readFile(target).then(
          (b) => sha256(b) === known.sha256,
          () => false,
        ));

      if (upToDate) unchanged++;
      else {
        await cutout(photo, target);
        assets[key] = {
          url: `from:${photoHash}`,
          version: CUTOUT_VERSION,
          sha256: sha256(await readFile(target)),
        };
        cutOut++;
      }
      players[player.id] = {
        ...player,
        headshot: { cutout: `assets/${key}`, original: origin, source },
      };
    } catch (error) {
      warnings.push(`Headshot for ${player.displayName} failed: ${(error as Error).message}`);
    }
  }
  await saveManifest(originalsRoot, originals);
  await saveManifest(assetsRoot, assets);
  return { players, downloaded, cutOut, unchanged, warnings };
}
