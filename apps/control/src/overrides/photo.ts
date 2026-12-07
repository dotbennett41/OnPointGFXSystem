// A photo the producer picked for a player or team, cropped the way season setup crops ESPN's
// (jobs/season/headshot.py): from the top of the person, as wide as the person, 3 units tall for
// every 4 wide, drawn at 400 x 300. The geometry is plain arithmetic and tested; the decoding and
// the canvas are the browser's, behind `cropPhoto`.

export const CUTOUT_WIDTH = 400;
export const CUTOUT_HEIGHT = 300;
const RATIO = 3 / 4;
/** A pixel is part of the person when it is at least this opaque (the same threshold as the job). */
const SOLID = 16;
/** A photo counts as already cut out when this share of it is see-through. */
const CUT_OUT_SHARE = 0.05;

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the person is: the bounding box of the solid pixels, or null for an empty picture. */
export function playerBox(alpha: ArrayLike<number>, width: number, height: number): Box | null {
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x]! >= SOLID) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        bottom = y;
      }
    }
  }
  return right < 0 ? null : { left, top, right: right + 1, bottom: bottom + 1 };
}

/** True when the photo is a flat picture with no real transparency, so its background stays. */
export function hasBackground(alpha: ArrayLike<number>): boolean {
  let seeThrough = 0;
  for (let i = 0; i < alpha.length; i++) if (alpha[i]! < 250) seeThrough++;
  return seeThrough < alpha.length * CUT_OUT_SHARE;
}

export interface CropRect {
  /** Where to read from in the photo. May run past the bottom: the rest is left transparent. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function cutoutRect(box: Box): CropRect {
  const sw = box.right - box.left;
  return { sx: box.left, sy: box.top, sw, sh: Math.round(sw * RATIO) };
}

export interface CroppedPhoto {
  dataUrl: string;
  /** The photo had a background. Nothing in the browser removes it, so it will draw as a box. */
  hasBackground: boolean;
}

/** What `cropPhoto` needs from the browser, so a test can stand in for it. */
export interface PhotoDeps {
  decode(file: Blob): Promise<{
    width: number;
    height: number;
    /** The alpha channel, one byte per pixel. */
    alpha(): Uint8ClampedArray;
    /** Draws the source rectangle into a 400 x 300 transparent canvas and returns it as a data URL. */
    render(rect: CropRect): Promise<string>;
  }>;
}

export async function cropPhoto(file: Blob, deps: PhotoDeps): Promise<CroppedPhoto> {
  const image = await deps.decode(file);
  const alpha = image.alpha();
  const box = playerBox(alpha, image.width, image.height);
  if (!box) throw new Error('That picture is empty.');
  return { dataUrl: await image.render(cutoutRect(box)), hasBackground: hasBackground(alpha) };
}

/** The real decoder: createImageBitmap and a canvas. */
export const browserPhotoDeps: PhotoDeps = {
  async decode(file) {
    const bitmap = await createImageBitmap(file);
    const read = new OffscreenCanvas(bitmap.width, bitmap.height);
    const readCtx = read.getContext('2d')!;
    readCtx.drawImage(bitmap, 0, 0);
    const pixels = readCtx.getImageData(0, 0, bitmap.width, bitmap.height).data;
    return {
      width: bitmap.width,
      height: bitmap.height,
      alpha() {
        const out = new Uint8ClampedArray(bitmap.width * bitmap.height);
        for (let i = 0; i < out.length; i++) out[i] = pixels[i * 4 + 3]!;
        return out;
      },
      async render(rect) {
        const canvas = new OffscreenCanvas(CUTOUT_WIDTH, CUTOUT_HEIGHT);
        const ctx = canvas.getContext('2d')!;
        // The part of the crop that lies below the photo stays transparent.
        const visibleH = Math.min(rect.sh, bitmap.height - rect.sy);
        ctx.drawImage(
          bitmap,
          rect.sx,
          rect.sy,
          rect.sw,
          visibleH,
          0,
          0,
          CUTOUT_WIDTH,
          (visibleH / rect.sh) * CUTOUT_HEIGHT,
        );
        const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.88 });
        const bytes = new Uint8Array(await blob.arrayBuffer());
        let binary = '';
        for (const b of bytes) binary += String.fromCharCode(b);
        return `data:image/webp;base64,${btoa(binary)}`;
      },
    };
  },
};
