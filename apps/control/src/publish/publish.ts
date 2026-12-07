import type { Store } from '../state/index.ts';
import {
  currentContent,
  EpisodeError,
  fingerprint,
  type Episode,
  type EpisodeStamp,
} from './episode.ts';
import { EpisodeExists, type EpisodeTransport } from './transport.ts';

// Publish: write the active rundown as the next numbered episode, then remember what was written so
// the button can say whether the rundown has changed since.

export interface PublishOptions {
  store: Store;
  transport: EpisodeTransport;
  stamp: EpisodeStamp;
  now?: () => Date;
}

export interface Published {
  episode: Episode;
  /** Items that could not be read and were left out. */
  unreadable: number;
  /** Where it was written, for example "Shared folder Program". */
  label: string;
}

const ATTEMPTS = 5;

export async function publishEpisode(options: PublishOptions): Promise<Published> {
  const { store, transport, stamp } = options;
  const now = options.now ?? (() => new Date());
  const current = currentContent(store.get(), stamp);
  if (!current) throw new EpisodeError('There is no rundown to publish. Build one first.');
  if (current.content.rundown.items.length === 0)
    throw new EpisodeError('The rundown is empty. Add items before publishing.');

  const listing = await transport.list();
  const doc = store.get();
  // Above everything seen in the folder and everything this PC has published, so a number is never
  // reused even when the folder lost a file.
  let number =
    Math.max(0, ...listing.episodes.map((e) => e.number), ...doc.published.map((p) => p.number)) +
    1;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1, number += 1) {
    const episode: Episode = {
      format: 1,
      number,
      publishedAt: now().toISOString(),
      publishedBy: doc.machine,
      stamp,
      rundown: current.content.rundown,
      overrides: current.content.overrides,
    };
    let label: string;
    try {
      ({ label } = await transport.write(episode));
    } catch (error) {
      // Another PC took that number between listing and writing: try the next.
      if (error instanceof EpisodeExists) continue;
      throw error;
    }
    store.update((draft) => {
      draft.published.push({
        number,
        publishedAt: episode.publishedAt,
        rundownId: current.content.rundown.id,
        fingerprint: fingerprint(current.content),
      });
    });
    return { episode, unreadable: current.unreadable, label };
  }
  throw new EpisodeError('Could not find a free version number. Try again.');
}
