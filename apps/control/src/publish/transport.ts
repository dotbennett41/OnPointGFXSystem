import type { FileHandleLike } from '../state/index.ts';
import {
  episodeFileName,
  episodeNumberOf,
  EpisodeError,
  infoOf,
  parseEpisode,
  serializeEpisode,
  type Episode,
  type EpisodeInfo,
} from './episode.ts';

// How an episode gets from the build room to the control room. A transport lists, reads and writes
// numbered episode files, and never replaces one: a number is written once.

export interface Listing {
  episodes: EpisodeInfo[];
  /** Files that look like episodes but cannot be read, in plain words. */
  problems: string[];
}

export interface EpisodeTransport {
  readonly kind: 'folder' | 'bridge' | 'memory' | 'combined';
  /** For the screen, for example "Shared folder Program". */
  readonly label: string;
  list(): Promise<Listing>;
  read(number: number): Promise<Episode>;
  /** Throws EpisodeExists when that number is already there. Says where it was written. */
  write(episode: Episode): Promise<{ label: string }>;
}

export class EpisodeExists extends EpisodeError {
  readonly number: number;
  constructor(number: number) {
    super(`Version ${number} already exists.`);
    this.name = 'EpisodeExists';
    this.number = number;
  }
}

const byNumber = (a: EpisodeInfo, b: EpisodeInfo) => b.number - a.number;

/** In memory, for tests and for a build room with nowhere to put a file. */
export function memoryTransport(
  label = 'Memory',
): EpisodeTransport & { files: Map<number, string> } {
  const files = new Map<number, string>();
  return {
    kind: 'memory',
    label,
    files,
    async list() {
      const episodes: EpisodeInfo[] = [];
      const problems: string[] = [];
      for (const [number, text] of files) {
        try {
          episodes.push(infoOf(parseEpisode(text)));
        } catch (error) {
          problems.push(`${episodeFileName(number)}: ${(error as Error).message}`);
        }
      }
      return { episodes: episodes.sort(byNumber), problems };
    },
    async read(number) {
      const text = files.get(number);
      if (text === undefined) throw new EpisodeError(`Version ${number} is not there.`);
      return parseEpisode(text);
    },
    async write(episode) {
      if (files.has(episode.number)) throw new EpisodeExists(episode.number);
      files.set(episode.number, serializeEpisode(episode));
      return { label };
    },
  };
}

/** The parts of a folder the transport uses. The real FileSystemDirectoryHandle has all of them. */
export interface EpisodeDir {
  readonly name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<EpisodeDir>;
  values(): AsyncIterable<{ kind: string; name: string }>;
}

const FOLDER = 'episodes';
const isNotFound = (error: unknown) =>
  (error as { name?: string } | null)?.name === 'NotFoundError';

/** Episode files in an `episodes` folder inside the shared folder. */
export function folderTransport(root: EpisodeDir): EpisodeTransport {
  const episodes = (create: boolean) => root.getDirectoryHandle(FOLDER, { create });
  return {
    kind: 'folder',
    label: `Shared folder ${root.name}`,
    async list() {
      let dir: EpisodeDir;
      try {
        dir = await episodes(false);
      } catch (error) {
        if (isNotFound(error)) return { episodes: [], problems: [] };
        throw error;
      }
      const found: EpisodeInfo[] = [];
      const problems: string[] = [];
      for await (const entry of dir.values()) {
        if (entry.kind !== 'file' || episodeNumberOf(entry.name) === null) continue;
        try {
          const text = await (await (await dir.getFileHandle(entry.name)).getFile()).text();
          found.push(infoOf(parseEpisode(text), entry.name));
        } catch (error) {
          problems.push(`${entry.name}: ${(error as Error).message}`);
        }
      }
      return { episodes: found.sort(byNumber), problems };
    },
    async read(number) {
      const file = episodeFileName(number);
      let text: string;
      try {
        const dir = await episodes(false);
        text = await (await (await dir.getFileHandle(file)).getFile()).text();
      } catch (error) {
        if (isNotFound(error)) throw new EpisodeError(`Version ${number} is not in the folder.`);
        throw error;
      }
      return parseEpisode(text);
    },
    async write(episode) {
      const dir = await episodes(true);
      const file = episodeFileName(episode.number);
      try {
        await dir.getFileHandle(file);
        throw new EpisodeExists(episode.number);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
      const handle = await dir.getFileHandle(file, { create: true });
      const out = await handle.createWritable();
      await out.write(serializeEpisode(episode));
      await out.close();
      return { label: `Shared folder ${root.name}` };
    },
  };
}
