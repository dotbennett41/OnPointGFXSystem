import type { EpisodeInfo, EpisodeStamp, EpisodeTransport } from '../publish/index.ts';
import { RundownItem } from '../rundown/item.ts';
import type { LoadedEpisode, StateDoc, Store } from '../state/index.ts';

// Load: the control room takes a published version and runs it. Loading copies the whole episode
// into the state file, so the show runs with no folder or bridge and survives a reload. It never
// touches a graphic on air: what is on air is held by the output and the control link, not by the
// rundown.

export interface Mismatch {
  /** In plain words, for the warning. */
  text: string;
}

/**
 * Where an episode's stamp differs from the data this PC has. Either one means the graphics may not
 * be what the producer saw: a different week has different games, and a different season data
 * version can mean different rosters, names or photos.
 */
export function stampMismatch(episode: EpisodeStamp, here: EpisodeStamp): Mismatch[] {
  const found: Mismatch[] = [];
  if (episode.week !== here.week)
    found.push({
      text: `It was built for week ${episode.week}, and this PC has week ${here.week}. Games and scores may not be what the producer saw.`,
    });
  if (episode.seasonDataVersion !== here.seasonDataVersion)
    found.push({
      text: `It was built with season data ${episode.seasonDataVersion}, and this PC has ${here.seasonDataVersion}. Names, numbers and photos may differ.`,
    });
  return found;
}

export type LoadResult =
  | { status: 'loaded'; number: number; droppedFixes: number }
  /** The stamp does not match: nothing was changed. Call again with `confirmed` to go ahead. */
  | { status: 'mismatch'; number: number; reasons: Mismatch[] };

export interface LoadOptions {
  store: Store;
  transport: EpisodeTransport;
  number: number;
  here: EpisodeStamp;
  /** The operator has seen the mismatch warning and chose to load anyway. */
  confirmed?: boolean;
  now?: () => Date;
}

/**
 * Reads a version and makes it the one this PC runs. Local quick fixes are dropped: they belong to
 * the version they were made on, and the caller says how many in the warning beforehand.
 */
export async function loadEpisode(options: LoadOptions): Promise<LoadResult> {
  const { store, transport, number } = options;
  const episode = await transport.read(number);
  const reasons = stampMismatch(episode.stamp, options.here);
  if (reasons.length > 0 && !options.confirmed) return { status: 'mismatch', number, reasons };
  const loaded: LoadedEpisode = {
    number: episode.number,
    loadedAt: (options.now?.() ?? new Date()).toISOString(),
    publishedAt: episode.publishedAt,
    publishedBy: episode.publishedBy.name,
    name: episode.rundown.name,
    stamp: episode.stamp,
    rundownId: episode.rundown.id,
    items: episode.rundown.items,
    overrides: episode.overrides,
  };
  const droppedFixes = store.get().quickFixes.length;
  store.update((doc) => {
    doc.loaded = loaded;
    doc.quickFixes = [];
  });
  return { status: 'loaded', number, droppedFixes };
}

/** Go back to running this PC's own rundown. Local quick fixes belong to the episode, so they go. */
export function unload(store: Store): void {
  store.update((doc) => {
    doc.loaded = null;
    doc.quickFixes = [];
  });
}

/** The newest published version that is newer than the one running (or any, when none is loaded). */
export function newerVersion(
  loaded: Pick<LoadedEpisode, 'number'> | null,
  episodes: readonly EpisodeInfo[],
): EpisodeInfo | null {
  const newest = episodes.reduce<EpisodeInfo | null>(
    (best, e) => (!best || e.number > best.number ? e : best),
    null,
  );
  return newest && (!loaded || newest.number > loaded.number) ? newest : null;
}

/** The items Live plays: the loaded episode's, else the active rundown's. Unreadable ones are skipped. */
export function liveSource(doc: StateDoc): { items: RundownItem[]; unreadable: number } {
  const raw = doc.loaded
    ? doc.loaded.items
    : (doc.rundowns.find((r) => r.id === doc.activeRundownId)?.items ?? []);
  const items: RundownItem[] = [];
  let unreadable = 0;
  for (const entry of raw) {
    const parsed = RundownItem.safeParse(entry);
    if (parsed.success) items.push(parsed.data);
    else unreadable += 1;
  }
  return { items, unreadable };
}
