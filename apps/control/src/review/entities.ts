import type {
  Game,
  OverrideEntry,
  Player,
  SeasonData,
  Snapshot,
  Sport,
  Standings,
  Team,
} from '@extra-point/schema';
import { formatWhen } from '@extra-point/templates/src/data.ts';
import { SPORT_LABEL } from '../games.ts';

// Browsing and searching the data on the Review screen, and listing one entity's fields with
// where each value came from and whether an override changed it.

export type EntityKind = 'team' | 'player' | 'guest' | 'game' | 'standings';

export interface EntityHit {
  /** The override path prefix: "players.wku-mbb-0012". Standings tables have no overrides. */
  key: string;
  kind: EntityKind;
  label: string;
  detail: string;
  sport: Sport | null;
}

export interface Data {
  season: SeasonData;
  snapshot: Snapshot;
  /** The show's time zone: a night game's stored UTC time is already the next day. */
  timezone: string;
}

const school = (data: Data, id: string) => data.season.teams[id]?.school ?? id;

export function gameLabel(data: Data, game: Game): string {
  return `${school(data, game.awayTeamId)} at ${school(data, game.homeTeamId)}`;
}

// Building the list walks every player and game, so it is kept until the data changes.
const cache = new WeakMap<object, { season: SeasonData; hits: EntityHit[] }>();

function allHits(data: Data): EntityHit[] {
  const kept = cache.get(data.snapshot);
  if (kept && kept.season === data.season) return kept.hits;
  const hits = buildHits(data);
  cache.set(data.snapshot, { season: data.season, hits });
  return hits;
}

function buildHits(data: Data): EntityHit[] {
  const hits: EntityHit[] = [];
  for (const team of Object.values(data.season.teams))
    hits.push({
      key: `teams.${team.id}`,
      kind: 'team',
      label: team.school,
      detail: [team.abbrev, team.conference].filter(Boolean).join(' · '),
      sport: null,
    });
  const person = (player: Player, kind: 'player' | 'guest') =>
    hits.push({
      key: `${kind === 'player' ? 'players' : 'guestPlayers'}.${player.id}`,
      kind,
      label: player.displayName,
      detail: `${school(data, player.teamId)} · ${SPORT_LABEL[player.sport]}${player.jersey ? ` · #${player.jersey}` : ''}${kind === 'guest' ? ' · from a box score' : ''}`,
      sport: player.sport,
    });
  for (const p of Object.values(data.season.players)) person(p, 'player');
  for (const p of Object.values(data.snapshot.guestPlayers)) person(p, 'guest');
  for (const game of Object.values(data.snapshot.games))
    hits.push({
      key: `games.${game.id}`,
      kind: 'game',
      label: gameLabel(data, game),
      detail: `${SPORT_LABEL[game.sport]} · ${formatWhen(game.date, data.timezone).date} · ${game.status}`,
      sport: game.sport,
    });
  data.snapshot.standings.forEach((s, i) =>
    hits.push({
      key: `standings.${i}`,
      kind: 'standings',
      label: `${s.conference} standings`,
      detail: `${SPORT_LABEL[s.sport]} · ${s.rows.length} teams`,
      sport: s.sport,
    }),
  );
  return hits;
}

/** Every word of the query must appear in the label or detail. Names that start with it come first. */
export function searchEntities(data: Data, query: string, limit = 40): EntityHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const scored: { hit: EntityHit; score: number }[] = [];
  for (const hit of allHits(data)) {
    const label = hit.label.toLowerCase();
    const haystack = `${label} ${hit.detail.toLowerCase()}`;
    if (!words.every((w) => haystack.includes(w))) continue;
    scored.push({
      hit,
      score: words.every((w) => label.split(/\s+/).some((p) => p.startsWith(w))) ? 0 : 1,
    });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.hit.label.localeCompare(b.hit.label))
    .slice(0, limit)
    .map((s) => s.hit);
}

export type FieldType = 'text' | 'color' | 'photo' | 'readonly';

export interface FieldRow {
  /** The override path, for example "players.wku-mbb-0012.displayName". */
  path: string;
  label: string;
  type: FieldType;
  /** What graphics use now, overrides included. Null is shown as missing. */
  value: string | null;
  /** What the data has without overrides. */
  original: string | null;
  /** Where the original came from: "espn", "manual", "fixture". */
  source: string;
  /** The override that changed it, if any. */
  override: 'permanent' | 'week' | null;
}

type FieldDef = { path: string; label: string; type: FieldType };

const TEAM_FIELDS: FieldDef[] = [
  { path: 'school', label: 'School', type: 'text' },
  { path: 'shortName', label: 'Short name', type: 'text' },
  { path: 'abbrev', label: 'Abbreviation', type: 'text' },
  { path: 'mascot', label: 'Mascot', type: 'text' },
  { path: 'conference', label: 'Conference', type: 'text' },
  { path: 'colors.primary', label: 'Primary color', type: 'color' },
  { path: 'colors.secondary', label: 'Secondary color', type: 'color' },
  { path: 'logos.primary', label: 'Logo', type: 'photo' },
  { path: 'logos.onDark', label: 'Logo for dark backgrounds', type: 'photo' },
  { path: 'logos.onColor', label: 'Logo on the team color', type: 'photo' },
  { path: 'logos.onLight', label: 'Logo for light backgrounds', type: 'photo' },
];
const PLAYER_FIELDS: FieldDef[] = [
  { path: 'displayName', label: 'Name on graphics', type: 'text' },
  { path: 'jersey', label: 'Jersey number', type: 'text' },
  { path: 'position', label: 'Position', type: 'text' },
  { path: 'classYear', label: 'Class', type: 'text' },
  { path: 'hometown', label: 'Hometown', type: 'text' },
  { path: 'height', label: 'Height', type: 'text' },
  { path: 'headshot.cutout', label: 'Photo', type: 'photo' },
];
const GAME_FIELDS: FieldDef[] = [
  { path: 'venue', label: 'Venue', type: 'text' },
  { path: 'broadcast', label: 'TV', type: 'text' },
  { path: 'date', label: 'Start (UTC)', type: 'readonly' },
  { path: 'status', label: 'Status', type: 'readonly' },
  { path: 'conferenceGame', label: 'Conference game', type: 'readonly' },
];

const dig = (node: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (n, k) => (n && typeof n === 'object' ? (n as Record<string, unknown>)[k] : undefined),
      node,
    );
const show = (v: unknown): string | null =>
  v === null || v === undefined ? null : typeof v === 'string' ? v : JSON.stringify(v);

function rowsFor(
  key: string,
  defs: FieldDef[],
  now: unknown,
  original: unknown,
  source: string,
  overrides: readonly OverrideEntry[],
  week: string,
): FieldRow[] {
  return defs.map((d) => {
    const path = `${key}.${d.path}`;
    // This week's edit wins over a permanent one, as it does when applied.
    const week_ = overrides.find((o) => o.path === path && o.scope === 'week' && o.week === week);
    const perm = overrides.find((o) => o.path === path && o.scope === 'permanent');
    return {
      path,
      label: d.label,
      type: d.type,
      value: show(dig(now, d.path)),
      original: show(dig(original, d.path)),
      source:
        (dig(
          original,
          `${d.path === 'headshot.cutout' ? 'headshot.source' : 'prov.source'}`,
        ) as string) ?? source,
      override: week_ ? 'week' : perm ? 'permanent' : null,
    };
  });
}

/** The fields of one entity. `applied` is the data with overrides on it, `base` the data without. */
export function entityFields(
  base: Data,
  applied: Data,
  overrides: readonly OverrideEntry[],
  week: string,
  hit: Pick<EntityHit, 'key' | 'kind'>,
): FieldRow[] {
  const id = hit.key.split('.').slice(1).join('.');
  const pick = <T>(d: Data, kind: EntityKind): T | undefined =>
    (kind === 'team'
      ? d.season.teams[id]
      : kind === 'player'
        ? d.season.players[id]
        : kind === 'guest'
          ? d.snapshot.guestPlayers[id]
          : d.snapshot.games[id]) as T | undefined;
  const orig = pick<Team | Player | Game>(base, hit.kind);
  const now = pick<Team | Player | Game>(applied, hit.kind);
  if (!orig || !now) return [];
  const defs =
    hit.kind === 'team' ? TEAM_FIELDS : hit.kind === 'game' ? GAME_FIELDS : PLAYER_FIELDS;
  return rowsFor(hit.key, defs, now, orig, orig.prov.source, overrides, week);
}

export function standingsRows(data: Data, hit: Pick<EntityHit, 'key'>): string[][] {
  const table: Standings | undefined = data.snapshot.standings[Number(hit.key.split('.')[1])];
  if (!table) return [];
  return table.rows
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map((r) => [
      String(r.rank),
      school(data, r.teamId),
      `${r.overall.wins}-${r.overall.losses}`,
      r.conference ? `${r.conference.wins}-${r.conference.losses}` : '',
    ]);
}

/** Resolves a report's `entity` ("players.wku-mbb-5460050") to something the Fix button can open. */
export function hitForEntity(data: Data, entity: string): EntityHit | null {
  const [root, ...rest] = entity.split('.');
  const id = rest.join('.');
  const found = allHits(data).find((h) => h.key === `${root}.${id}`);
  return found ?? null;
}
