import path from 'node:path';

// Which files of the data folder go onto the published site. originals/ holds the photos as
// downloaded, which stay out; the cutouts in assets/ are published. .git never is.
export function publishable(dataDir: string, file: string): boolean {
  const parts = path.relative(dataDir, file).split(path.sep);
  return !parts.includes('.git') && parts[0] !== 'originals';
}
