import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Runs jobs/season/headshot.py on one photo. Python is only used here, for the picture work.
// XP_PYTHON points at a different Python, for example one with rembg installed in a venv.
export type CutoutFn = (input: string, output: string) => Promise<{ removedBackground: boolean }>;

const SCRIPT = fileURLToPath(new URL('./headshot.py', import.meta.url));

export const runCutout: CutoutFn = (input, output) =>
  new Promise((resolve, reject) => {
    execFile(
      process.env['XP_PYTHON'] ?? 'python3',
      [SCRIPT, input, output],
      { timeout: 120_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          // The script's own message is the last line it wrote; fall back to the error.
          const lastLine = stderr.trim().split('\n').pop();
          reject(new Error(lastLine || error.message));
          return;
        }
        try {
          const result = JSON.parse(stdout.trim().split('\n').pop() ?? '') as {
            removedBackground?: boolean;
          };
          resolve({ removedBackground: result.removedBackground === true });
        } catch {
          reject(new Error(`unexpected answer from headshot.py: ${stdout.slice(0, 200)}`));
        }
      },
    );
  });
