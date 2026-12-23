import type { Game, Sport } from '@extra-point/schema';
import { formatWhen } from '@extra-point/templates/src/data.ts';
import type { RundownEnv } from './env.ts';
import { newItem, type RundownItem } from './item.ts';
import { KIND_LIST, KINDS } from './kinds.ts';
import { resolveItem } from './resolve.ts';

// The picker behind "Add": type a few words ("standings football", "player card smith") and get
// concrete items to add. Every option knows how to make its item with sensible choices filled in,
// so adding is one click and the edit panel is only for changing something.

export interface PickerOption {
  id: string;
  label: string;
  /** Smaller text under the label. */
  detail: string;
  /** The sport it is about, or null for one that has none (a lower third, the corner bug). */
  sport: Sport | null;
  make(newId: () => string): RundownItem;
}

const schoolOf = (env: RundownEnv, id: string) => env.season.teams[id]?.school ?? id;

function baseOptions(env: RundownEnv): PickerOption[] {
  const out: PickerOption[] = [];
  // Only sports with something in this week's data: offering a sport with no games just makes
  // blocked items and a long list.
  const present = new Set<string>([
    ...Object.values(env.snapshot.games).map((g) => g.sport),
    ...env.snapshot.standings.map((t) => t.sport),
  ]);
  const sports = (Object.entries(env.sports) as [Sport, { label: string }][]).filter(([sport]) =>
    present.has(sport),
  );
  for (const kind of KIND_LIST) {
    if (!kind.needsSport) {
      out.push({
        id: kind.template,
        label: kind.label,
        detail: '',
        sport: null,
        make: (newId) => newItem(newId(), kind.template, null, kind.defaults(env, null)),
      });
      continue;
    }
    for (const [sport, info] of sports) {
      // A card or a leaders list needs player stats, so a sport with none is not offered.
      if (
        ['stat-leaders', 'player-card', 'head-to-head'].includes(kind.template) &&
        !env.sports[sport]?.config
      )
        continue;
      out.push({
        id: `${kind.template}:${sport}`,
        label: `${kind.label} · ${info.label}`,
        detail: '',
        sport,
        make: (newId) => newItem(newId(), kind.template, sport, kind.defaults(env, sport)),
      });
    }
  }
  // One stat leaders option per category, so "points per game" finds the right list.
  for (const [sport, info] of sports) {
    const leaders = env.sports[sport]?.config?.leaders;
    if (!leaders) continue;
    for (const [category, def] of Object.entries(leaders as Record<string, { label: string }>))
      out.push({
        id: `stat-leaders:${sport}:${category}`,
        label: `Stat leaders · ${info.label} · ${def.label}`,
        detail: 'team',
        sport,
        make: (newId) =>
          newItem(newId(), 'stat-leaders', sport, {
            ...KINDS['stat-leaders']!.defaults(env, sport),
            category,
          }),
      });
  }
  return out;
}

function playerOptions(env: RundownEnv, words: string[]): PickerOption[] {
  const out: PickerOption[] = [];
  const people = [
    ...Object.values(env.season.players),
    ...Object.values(env.snapshot.guestPlayers),
  ];
  for (const player of people) {
    const name = player.displayName.toLowerCase();
    if (!words.some((w) => name.split(/\s+/).some((p) => p.startsWith(w)))) continue;
    if (!env.sports[player.sport]?.config) continue;
    const detail = `${schoolOf(env, player.teamId)}${player.jersey ? ` · #${player.jersey}` : ''}`;
    out.push({
      id: `player-card:${player.id}`,
      label: `Player card · ${player.displayName} · ${env.sports[player.sport]!.label}`,
      detail,
      sport: player.sport,
      make: (newId) =>
        newItem(newId(), 'player-card', player.sport, {
          ...KINDS['player-card']!.defaults(env, player.sport),
          player: { id: player.id },
        }),
    });
  }
  return out;
}

function gameOptions(env: RundownEnv, words: string[]): PickerOption[] {
  const out: PickerOption[] = [];
  const games = Object.values(env.snapshot.games).sort((a, b) => b.date.localeCompare(a.date));
  for (const game of games as Game[]) {
    const away = schoolOf(env, game.awayTeamId);
    const home = schoolOf(env, game.homeTeamId);
    const names = `${away} ${home}`.toLowerCase();
    if (!words.some((w) => names.split(/\s+/).some((p) => p.startsWith(w)))) continue;
    const template = game.status === 'scheduled' ? 'matchup-preview' : 'final-score';
    if (game.status !== 'final' && game.status !== 'scheduled') continue;
    const info = env.sports[game.sport];
    if (!info) continue;
    out.push({
      id: `${template}:${game.id}`,
      label: `${KINDS[template]!.label} · ${away} at ${home} · ${formatWhen(game.date, env.timezone).date}`,
      detail: info.label,
      sport: game.sport,
      make: (newId) => newItem(newId(), template, game.sport, { game: { id: game.id } }),
    });
  }
  return out;
}

/** Options matching every word of the query, best first. An empty query lists the plain ones. */
export function pickerOptions(
  env: RundownEnv,
  query: string,
  limit = 30,
  /** Only this sport's options (and the ones with no sport). Null or left out: every sport. */
  sport: Sport | null = null,
): PickerOption[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const all = [
    ...baseOptions(env),
    ...(words.length > 0 ? [...playerOptions(env, words), ...gameOptions(env, words)] : []),
  ].filter((o) => sport === null || o.sport === null || o.sport === sport);
  if (words.length === 0)
    return all.filter((o) => !o.id.startsWith('stat-leaders:')).slice(0, limit);
  const matches = all.filter((o) => {
    const haystack = `${o.label} ${o.detail}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
  return matches
    .map((option) => ({
      option,
      score: option.label.toLowerCase().startsWith(words[0]!) ? 0 : 1,
    }))
    .sort((a, b) => a.score - b.score)
    .map((m) => m.option)
    .slice(0, limit);
}

/** One card in the "Add a graphic" gallery: a kind of graphic, not a particular game or player. */
export interface GalleryEntry {
  template: string;
  /** The kind's name, shown under its picture. */
  label: string;
  /** The sport a new one starts with, or null for a kind that has none. */
  sport: Sport | null;
  /** Drawn for the card. Has example words in the text pieces so the picture is not empty. */
  preview: RundownItem;
  /** What clicking the card adds: the kind with sensible choices and nothing typed. */
  make(newId: () => string): RundownItem;
}

// What a text graphic shows in its card, so a lower third is not an empty frame.
const SAMPLE_TEXT: Record<string, Record<string, string>> = {
  'lower-third-name': { name: 'Name Here', title: 'Title or role' },
  'lower-third-topic': { topic: 'Topic of the segment' },
  'corner-bug': { label: 'The Extra Point' },
  'full-screen-text': { text: 'Something worth putting up on screen.', attribution: 'Who said it' },
};

/**
 * One card for every kind of graphic, once, whatever sports there are. A kind about a sport starts
 * with `preferred` when it fits, else the first sport that has data; the sport and the game are then
 * changed in the path bar.
 */
export function galleryEntries(env: RundownEnv, preferred: Sport | null = null): GalleryEntry[] {
  const present = new Set<string>([
    ...Object.values(env.snapshot.games).map((g) => g.sport),
    ...env.snapshot.standings.map((t) => t.sport),
  ]);
  const sports = (Object.keys(env.sports) as Sport[]).filter((s) => present.has(s));
  const needsStats = ['stat-leaders', 'player-card', 'head-to-head'];
  const out: GalleryEntry[] = [];
  for (const kind of KIND_LIST) {
    let sport: Sport | null = null;
    if (kind.needsSport) {
      const fits = sports.filter(
        (s) => !needsStats.includes(kind.template) || env.sports[s]?.config,
      );
      // The sport picked in the top bar when it fits. Otherwise the first sport that has something to
      // draw for this kind (the football season may be over while basketball has no games this week).
      const drawable = (s: Sport) =>
        resolveItem(
          newItem(
            'gallery',
            kind.template,
            s,
            kind.defaults(env, s),
            SAMPLE_TEXT[kind.template] ?? {},
          ),
          env,
        ).graphic !== null;
      sport =
        preferred && fits.includes(preferred)
          ? preferred
          : (fits.find(drawable) ?? fits[0] ?? null);
      // A kind with no sport it could be about has nothing to draw: leave it out.
      if (!sport) continue;
    }
    const params = kind.defaults(env, sport);
    out.push({
      template: kind.template,
      label: kind.label,
      sport,
      preview: newItem(
        `gallery:${kind.template}`,
        kind.template,
        sport,
        params,
        SAMPLE_TEXT[kind.template] ?? {},
      ),
      make: (newId) => newItem(newId(), kind.template, sport, kind.defaults(env, sport)),
    });
  }
  return out;
}
