import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Team } from '@extra-point/schema';
import { runLogoOnColor, setLogosOnColor } from './logo-on-color.ts';

// The picture tests run the real script, so they need Python with Pillow (CI installs it) and are
// skipped on a machine that lacks it.
const python = process.env['XP_PYTHON'] ?? 'python3';
const run = (code: string) => execFileSync(python, ['-c', code], { encoding: 'utf8' }).trim();
const hasPillow = (() => {
  try {
    execFileSync(python, ['-c', 'import PIL'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

let dir: string;
beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'logo-'));
  await mkdir(path.join(dir, 'assets/logos'), { recursive: true });
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A square logo of one color, with an optional border in another. */
function logo(name: string, fill: string, border = fill): string {
  const file = `assets/logos/${name}.png`;
  run(`from PIL import Image, ImageDraw
im = Image.new('RGBA', (80, 80), (0, 0, 0, 0))
ImageDraw.Draw(im).rectangle((10, 10, 70, 70), fill='${fill}', outline='${border}', width=8)
im.save(r'${path.join(dir, file)}')`);
  return file;
}
const team = (id: string, color: string | null, logos: Partial<Team['logos']>): Team => ({
  id,
  school: id,
  shortName: id,
  abbrev: id.toUpperCase(),
  mascot: null,
  conference: null,
  colors: { primary: color, secondary: null },
  logos: { primary: null, onDark: null, onLight: null, ...logos },
  sourceIds: {},
  prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
});
const settle = async (one: Team) => {
  const teams = { [one.id]: one };
  await setLogosOnColor(teams, dir, runLogoOnColor);
  return teams[one.id]!.logos;
};

describe.skipIf(!hasPillow)('a logo on its own team color', () => {
  it('leaves a logo that shows alone, and clears a pick that is no longer needed', async () => {
    const primary = logo('shows', '#f56423', '#ffffff');
    const logos = await settle(team('shows', 'f56423', { primary, onColor: 'assets/old.png' }));
    expect(logos).toMatchObject({ primary, onColor: null });
  });

  it("uses the school's own dark-background logo when the usual one vanishes", async () => {
    const primary = logo('orange', '#f56423');
    const onDark = logo('orange-dark', '#ffffff');
    expect((await settle(team('orange', 'f56423', { primary, onDark }))).onColor).toBe(onDark);
  });

  it('makes a white copy when neither shows, and a near-black one on a light color', async () => {
    for (const [id, color, expected] of [
      ['purple', '613394', '(255, 255, 255, 255)'],
      ['yellow', 'fdd023', '(17, 17, 17, 255)'],
    ] as const) {
      const primary = logo(id, `#${color}`);
      const made = (await settle(team(id, color, { primary, onDark: primary }))).onColor;
      expect(made).toBe(`assets/logos/${id}-on-color.png`);
      expect(
        run(
          `from PIL import Image\nprint(Image.open(r'${path.join(dir, made!)}').getpixel((40, 40)))`,
        ),
      ).toBe(expected);
    }
  });

  it('skips a file it cannot read and still answers for the rest', async () => {
    const primary = logo('fine', '#613394');
    const teams = {
      gone: team('gone', '613394', { primary: 'assets/logos/gone.png', onColor: 'keep.png' }),
      fine: team('fine', '613394', { primary }),
    };
    await setLogosOnColor(teams, dir, runLogoOnColor);
    expect(teams.gone.logos.onColor).toBe('keep.png');
    expect(teams.fine.logos.onColor).toBe('assets/logos/fine-on-color.png');
  });
});

it('asks only about teams with a logo and a color', async () => {
  const asked: string[] = [];
  const teams = {
    a: team('a', '613394', { primary: 'a.png' }),
    b: team('b', null, { primary: 'b.png' }),
    c: team('c', '613394', {}),
  };
  await setLogosOnColor(teams, dir, async (questions) => {
    asked.push(...questions.map((q) => q.id));
    return {};
  });
  expect(asked).toEqual(['a']);
});
