import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCutout } from './cutout.ts';

// These run the real picture script on small pictures made here. They need Python with Pillow
// (CI installs it) and are skipped, with a note, on a machine that lacks it.
const python = process.env['XP_PYTHON'] ?? 'python3';
const probe = (code: string) => execFileSync(python, ['-c', code], { encoding: 'utf8' }).trim();
const has = (module: string) => {
  try {
    execFileSync(python, ['-c', `import ${module}`], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const hasPillow = has('PIL');
const hasRembg = has('rembg');
if (!hasPillow)
  console.warn('headshot.test.ts: Pillow is not installed, so these tests are skipped');

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'headshot-'));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

// Makes a picture: a size, a mode, and a filled box (left, top, right, bottom) in a color.
const make = (name: string, size: [number, number], mode: 'RGBA' | 'RGB', box: number[] | null) => {
  const file = path.join(dir, name);
  const background = mode === 'RGBA' ? '(0,0,0,0)' : '(200,205,215)';
  const color = mode === 'RGBA' ? '(10,120,200,255)' : '(10,120,200)';
  probe(
    `from PIL import Image, ImageDraw
im = Image.new('${mode}', ${JSON.stringify(size)}, ${background})
box = ${box ? JSON.stringify(box) : 'None'}
if box: ImageDraw.Draw(im).rectangle(box, fill=${color})
im.save(${JSON.stringify(file)})`,
  );
  return file;
};
const info = (file: string) =>
  JSON.parse(
    probe(
      `import json
from PIL import Image
im = Image.open(${JSON.stringify(file)}).convert('RGBA')
a = im.getchannel('A')
print(json.dumps({'format': Image.open(${JSON.stringify(file)}).format, 'size': im.size, 'bbox': a.point(lambda v: 255 if v >= 16 else 0).getbbox()}))`,
    ),
  ) as { format: string; size: [number, number]; bbox: [number, number, number, number] | null };

describe.skipIf(!hasPillow)('headshot.py', () => {
  it('crops a see-through photo to a 400 x 300 WebP that starts at the top of the player', async () => {
    // A 600 x 436 photo, like ESPN's, with a 300-wide player starting 40 px down.
    const photo = make('espn.png', [600, 436], 'RGBA', [150, 40, 449, 435]);
    const out = path.join(dir, 'espn.webp');
    expect(await runCutout(photo, out)).toEqual({ removedBackground: false });
    const result = info(out);
    expect(result.format).toBe('WEBP');
    expect(result.size).toEqual([400, 300]);
    // The player fills the width, and touches the top edge.
    expect(result.bbox?.[0]).toBeLessThanOrEqual(1);
    expect(result.bbox?.[2]).toBeGreaterThanOrEqual(399);
    expect(result.bbox?.[1]).toBe(0);
  });

  it('cuts a tall player off below the chest, so every cutout has the same shape', async () => {
    const photo = make('tall.png', [400, 1000], 'RGBA', [100, 20, 299, 999]);
    const out = path.join(dir, 'tall.webp');
    await runCutout(photo, out);
    expect(info(out).size).toEqual([400, 300]);
  });

  it('leaves transparent space under a short player rather than stretching', async () => {
    const photo = make('short.png', [400, 300], 'RGBA', [50, 100, 349, 149]);
    const out = path.join(dir, 'short.webp');
    await runCutout(photo, out);
    const result = info(out);
    expect(result.size).toEqual([400, 300]);
    // The 50-px-tall player is a strip at the top; the rest is see-through.
    expect(result.bbox?.[1]).toBe(0);
    expect(result.bbox?.[3]).toBeLessThan(80);
  });

  it('says what is wrong when a photo has nothing in it or cannot be read', async () => {
    const empty = make('empty.png', [200, 200], 'RGBA', null);
    await expect(runCutout(empty, path.join(dir, 'empty.webp'))).rejects.toThrow(/nothing in it/);
    await expect(
      runCutout(path.join(dir, 'missing.png'), path.join(dir, 'x.webp')),
    ).rejects.toThrow(/cannot read the photo/);
  });

  it.skipIf(hasRembg)(
    'asks for rembg when a photo has a background and it is not installed',
    async () => {
      const flat = make('flat.jpg', [300, 300], 'RGB', [100, 50, 200, 250]);
      await expect(runCutout(flat, path.join(dir, 'flat.webp'))).rejects.toThrow(
        /rembg is not installed/,
      );
    },
  );

  it.skipIf(!hasRembg)(
    'removes the background of a flat photo when rembg is installed',
    async () => {
      const flat = make('flat2.jpg', [300, 300], 'RGB', [100, 50, 200, 250]);
      const out = path.join(dir, 'flat2.webp');
      expect((await runCutout(flat, out)).removedBackground).toBe(true);
      expect(info(out).size).toEqual([400, 300]);
    },
  );
});
