import { OverrideEntry } from '@extra-point/schema';
import { z } from 'zod';
import { RundownItem } from '../rundown/item.ts';
import { MachineInfo, type PublishedRecord, type StateDoc } from '../state/index.ts';

// A published episode: the rundown as the build room left it, and what the control room needs to run
// it the same way. A file that never changes once written, named by its number, so a version is
// always exactly what it was when it was published.
//
// What is in it: the rundown (the typed text and headlines are in its items), this week's overrides
// and every permanent override (including ones not yet committed to the repo), and a stamp of the
// snapshot week and season data version it was built against.
//
// What is not: quick fixes (local to a PC by design), the snapshot and the season data (both PCs load
// those from GitHub Pages, so only the rundown has to move).

export const EPISODE_FORMAT = 1;

export const EpisodeStamp = z.object({
  /** The snapshot week, for example "2026-W49". */
  week: z.string().min(1),
  /** Which season data file the snapshot was built against. */
  seasonDataVersion: z.string().min(1),
});
export type EpisodeStamp = z.infer<typeof EpisodeStamp>;

export const Episode = z.object({
  format: z.number().int().positive(),
  number: z.number().int().positive(),
  publishedAt: z.string(),
  publishedBy: MachineInfo,
  stamp: EpisodeStamp,
  rundown: z.object({
    id: z.string().min(1),
    name: z.string(),
    items: z.array(RundownItem),
  }),
  overrides: z.array(OverrideEntry),
});
export type Episode = z.infer<typeof Episode>;

/** What a transport lists, without reading every item. */
export interface EpisodeInfo {
  number: number;
  file: string;
  publishedAt: string;
  name: string;
  stamp: EpisodeStamp;
  machineName: string;
  items: number;
}

export class EpisodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EpisodeError';
  }
}

export const episodeFileName = (number: number) =>
  `episode-${String(number).padStart(3, '0')}.json`;

/** The number in a file name, or null for any other file (OneDrive conflict copies, notes). */
export function episodeNumberOf(file: string): number | null {
  const match = /^episode-(\d{3,})\.json$/.exec(file);
  return match ? Number(match[1]) : null;
}

export function serializeEpisode(episode: Episode): string {
  return `${JSON.stringify(episode, null, 2)}\n`;
}

export function parseEpisode(text: string): Episode {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new EpisodeError('The episode file is not valid JSON.');
  }
  const format = (raw as { format?: unknown } | null)?.format;
  if (typeof format === 'number' && format > EPISODE_FORMAT)
    throw new EpisodeError(
      `This episode is format ${format}, newer than this app understands (${EPISODE_FORMAT}). Update the app.`,
    );
  const parsed = Episode.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new EpisodeError(
      `The episode file does not match: ${issue?.path.join('.') || '(top)'}: ${issue?.message}`,
    );
  }
  return parsed.data;
}

export function infoOf(episode: Episode, file = episodeFileName(episode.number)): EpisodeInfo {
  return {
    number: episode.number,
    file,
    publishedAt: episode.publishedAt,
    name: episode.rundown.name,
    stamp: episode.stamp,
    machineName: episode.publishedBy.name,
    items: episode.rundown.items.length,
  };
}

/** What gets published, before it has a number: also what "changed since" compares. */
export interface EpisodeContent {
  rundown: Episode['rundown'];
  overrides: OverrideEntry[];
  stamp: EpisodeStamp;
}

/** The active rundown and overrides as they are now. Null when there is no rundown. */
export function currentContent(
  doc: StateDoc,
  stamp: EpisodeStamp,
): { content: EpisodeContent; unreadable: number } | null {
  const record = doc.rundowns.find((r) => r.id === doc.activeRundownId);
  if (!record) return null;
  const items: RundownItem[] = [];
  let unreadable = 0;
  for (const raw of record.items) {
    const parsed = RundownItem.safeParse(raw);
    if (parsed.success) items.push(parsed.data);
    else unreadable += 1;
  }
  return {
    unreadable,
    content: {
      rundown: { id: record.id, name: record.name, items },
      // This week's, and every permanent one. Another week's belong to that week.
      overrides: doc.overrides.filter((o) => o.scope === 'permanent' || o.week === stamp.week),
      stamp,
    },
  };
}

/** Key order must not change a fingerprint. */
function stable(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

/** A short fingerprint (cyrb53) of text. Not for security: only to tell "the same" from "changed". */
function hash(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

export function fingerprint(content: EpisodeContent): string {
  return hash(stable(content));
}

export type PublishStatus =
  | { kind: 'never' }
  /** Something was published, but from another rundown. */
  | { kind: 'other'; number: number; at: string }
  | { kind: 'current'; number: number; at: string }
  | { kind: 'changed'; number: number; at: string };

/** What the Publish button says: the last version this PC published, and whether the rundown moved on. */
export function publishStatus(doc: StateDoc, content: EpisodeContent | null): PublishStatus {
  const last = doc.published.reduce<PublishedRecord | null>(
    (best, r) => (!best || r.number > best.number ? r : best),
    null,
  );
  if (!last) return { kind: 'never' };
  const base = { number: last.number, at: last.publishedAt };
  if (!content || last.rundownId !== content.rundown.id) return { kind: 'other', ...base };
  return fingerprint(content) === last.fingerprint
    ? { kind: 'current', ...base }
    : { kind: 'changed', ...base };
}
