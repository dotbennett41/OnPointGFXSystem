import { OverrideEntry, type Overrides } from '@extra-point/schema';
import { z } from 'zod';

// The one local state document of a control app, written on every change. It holds what a person
// typed and chose: overrides, rundowns, quick fixes and episode history. It never holds the
// snapshot itself (that comes from the data folder), only which one this state was built against.
//
// One file per PC, not one shared file: two PCs on the same OneDrive folder would overwrite each
// other's file. What travels between PCs is a published episode file (Phase 4 step 7).

export const STATE_VERSION = 1;

export const MachineInfo = z.object({
  /** Random, made once per browser profile. Names this PC's state file. */
  id: z.string().min(1),
  /** What the person calls this PC, for the badge on quick fixes. */
  name: z.string(),
});
export type MachineInfo = z.infer<typeof MachineInfo>;

// A rundown. The items' shape belongs to the rundown model (Phase 4 step 2) and is checked there;
// the state file keeps whatever is in it, so adding fields never makes an old file unreadable.
export const RundownRecord = z.object({
  id: z.string().min(1),
  name: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  items: z.array(z.unknown()),
});
export type RundownRecord = z.infer<typeof RundownRecord>;

/** A fix made in the control room: typed text, a headline or one data field. Local to this PC. */
export const QuickFix = z.object({
  id: z.string().min(1),
  /** The rundown item it applies to. */
  itemId: z.string().min(1),
  /** What it changes: `headline`, `text.<name>` or a dotted path into the item's data. */
  field: z.string().min(1),
  value: z.unknown(),
  at: z.string(),
});
export type QuickFix = z.infer<typeof QuickFix>;

/** An episode this PC published, kept so the Publish button can say whether the rundown has changed. */
export const PublishedRecord = z.object({
  number: z.number().int().positive(),
  publishedAt: z.string(),
  rundownId: z.string().min(1),
  /** Of the content that was published (see publish/episode.ts), to compare with the rundown now. */
  fingerprint: z.string().min(1),
});
export type PublishedRecord = z.infer<typeof PublishedRecord>;

/**
 * The published episode this PC is running, kept whole so the show runs with no folder or bridge
 * (and survives a reload). The items are checked where they are used, like a rundown's.
 */
export const LoadedEpisode = z.object({
  number: z.number().int().positive(),
  loadedAt: z.string(),
  publishedAt: z.string(),
  /** The PC that published it, for the screen. */
  publishedBy: z.string(),
  name: z.string(),
  stamp: z.object({ week: z.string(), seasonDataVersion: z.string() }),
  rundownId: z.string().min(1),
  items: z.array(z.unknown()),
  overrides: z.array(OverrideEntry),
});
export type LoadedEpisode = z.infer<typeof LoadedEpisode>;

/** A rundown as it was when an episode aired, kept for the record. */
export const EpisodeRecord = z.object({
  id: z.string().min(1),
  name: z.string(),
  /** The snapshot week it was built against, for example "2026-W49". */
  week: z.string(),
  savedAt: z.string(),
  rundown: RundownRecord,
});
export type EpisodeRecord = z.infer<typeof EpisodeRecord>;

/** Choices a person makes about how this PC's control app behaves. Older files have none. */
export const Settings = z.object({
  /**
   * Adding a graphic to a rundown also adds a Blank item after it, so Enter takes the graphic and
   * Enter again clears it. On by default; turn it off if the show runs without them.
   */
  blankAfterNew: z.boolean().default(true),
});
export type Settings = z.infer<typeof Settings>;

export const StateDoc = z.object({
  version: z.number().int().positive(),
  machine: MachineInfo,
  savedAt: z.string(),
  /** The snapshot this state was last used with. */
  snapshot: z.object({ week: z.string(), pulledAt: z.string().nullable() }).nullable(),
  /** Both scopes in one list, in the config/overrides.json entry format. */
  overrides: z.array(OverrideEntry),
  rundowns: z.array(RundownRecord),
  activeRundownId: z.string().nullable(),
  quickFixes: z.array(QuickFix),
  history: z.array(EpisodeRecord),
  /** Older files have none. */
  published: z.array(PublishedRecord).default([]),
  /** The episode the Live screen runs. Null runs this PC's own active rundown. */
  loaded: LoadedEpisode.nullable().default(null),
  settings: Settings.default({ blankAfterNew: true }),
});
export type StateDoc = z.infer<typeof StateDoc>;

export function emptyState(machine: MachineInfo, now: Date): StateDoc {
  return {
    version: STATE_VERSION,
    machine,
    savedAt: now.toISOString(),
    snapshot: null,
    overrides: [],
    rundowns: [],
    activeRundownId: null,
    quickFixes: [],
    history: [],
    published: [],
    loaded: null,
    settings: { blankAfterNew: true },
  };
}

/** The overrides in the shape `applyOverrides` takes. */
export function overridesOf(doc: StateDoc): Overrides {
  return { version: 1, entries: doc.overrides } as Overrides;
}

export class StateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StateError';
  }
}

// Upgrades older files to the current version, one step at a time. Empty today: version 1 is the
// first. A file from a NEWER version is refused rather than read and silently cut down.
const migrations: Record<number, (raw: Record<string, unknown>) => Record<string, unknown>> = {};

export function parseState(text: string): StateDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new StateError('The state file is not valid JSON.');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw new StateError('The state file is not a state document.');
  let doc = raw as Record<string, unknown>;
  let version = doc['version'];
  if (typeof version !== 'number') throw new StateError('The state file has no version.');
  if (version > STATE_VERSION)
    throw new StateError(
      `The state file is version ${version}, newer than this app understands (${STATE_VERSION}). Update the app.`,
    );
  while (version < STATE_VERSION) {
    const step = migrations[version];
    if (!step) throw new StateError(`No way to upgrade a version ${version} state file.`);
    doc = step(doc);
    version += 1;
    doc['version'] = version;
  }
  const parsed = StateDoc.safeParse(doc);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new StateError(
      `The state file does not match: ${issue?.path.join('.') || '(top)'}: ${issue?.message}`,
    );
  }
  return parsed.data;
}
