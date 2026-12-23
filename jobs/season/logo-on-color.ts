import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Team } from '@extra-point/schema';

// Templates draw a school's logo on a pane in the school's own color. A logo in that same single color
// (Sam Houston's orange on orange) would vanish, so Season setup picks a version that shows. It runs
// logo_on_color.py once for every team, the way cutout.ts runs headshot.py.

export interface LogoQuestion {
  id: string;
  color: string;
  primary: string;
  onDark: string | null;
  /** Where to write a one-color copy, if neither file shows. */
  out: string;
}
export type LogoAnswer = 'primary' | 'onDark' | 'made';
export type LogoOnColorFn = (teams: LogoQuestion[]) => Promise<Record<string, LogoAnswer>>;

const SCRIPT = fileURLToPath(new URL('./logo_on_color.py', import.meta.url));

export const runLogoOnColor: LogoOnColorFn = (teams) =>
  new Promise((resolve, reject) => {
    const child = execFile(
      process.env['XP_PYTHON'] ?? 'python3',
      [SCRIPT],
      { timeout: 120_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new Error(stderr.trim().split('\n').pop() || error.message));
          return;
        }
        try {
          resolve(JSON.parse(stdout) as Record<string, LogoAnswer>);
        } catch {
          reject(new Error(`unexpected answer from logo_on_color.py: ${stdout.slice(0, 200)}`));
        }
      },
    );
    // A Python that will not start closes its input early. The callback above reports that.
    child.stdin?.on('error', () => {});
    child.stdin?.end(JSON.stringify(teams));
  });

/** Sets logos.onColor on every team that needs it, and clears it on every team that does not. */
export async function setLogosOnColor(
  teams: Record<string, Team>,
  dataDir: string,
  run: LogoOnColorFn,
): Promise<void> {
  const questions = Object.values(teams).flatMap((team): LogoQuestion[] => {
    const { primary, onDark } = team.logos;
    if (!primary || !team.colors.primary) return [];
    return [
      {
        id: team.id,
        color: team.colors.primary,
        primary: path.join(dataDir, primary),
        onDark: onDark ? path.join(dataDir, onDark) : null,
        out: path.join(dataDir, onColorPath(team.id)),
      },
    ];
  });
  if (questions.length === 0) return;
  const answers = await run(questions);
  for (const { id } of questions) {
    const answer = answers[id];
    if (!answer) continue; // its file could not be read, so what it had before stands
    const team = teams[id]!;
    const onColor =
      answer === 'made' ? onColorPath(id) : answer === 'onDark' ? team.logos.onDark : null;
    teams[id] = { ...team, logos: { ...team.logos, onColor } };
  }
}

const onColorPath = (id: string) => `assets/logos/${id}-on-color.png`;
