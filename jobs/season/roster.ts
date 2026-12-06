import { Player, type Sport } from '@extra-point/schema';
import { EspnAthlete } from '../adapters/espn/types.ts';

// Basketball rosters are a flat list. Football rosters are groups with an "items" list.
export function flatten(entries: readonly unknown[]): unknown[] {
  return entries.flatMap((entry) => {
    if (typeof entry === 'object' && entry !== null && 'items' in entry) {
      const items = (entry as { items: unknown }).items;
      return Array.isArray(items) ? items : [];
    }
    return [entry];
  });
}

// ESPN leaves a first or last name empty for some players, such as one-name players and
// players listed before their full name is entered. The display name is the fallback.
function splitName(a: { firstName: string; lastName: string; displayName: string }) {
  const words = a.displayName.trim().split(/\s+/).filter(Boolean);
  const given = a.firstName.trim();
  const family = a.lastName.trim();
  if (given) return { first: given, last: family || words.slice(1).join(' ') || given };
  // No first name: the display name is the best source for both parts.
  const first = words[0] ?? '';
  return { first, last: words.slice(1).join(' ') || family || first };
}

// ESPN fills in "UN" for a position nobody has entered. A graphic should leave it out, not print it.
const isUnspecified = (position: { abbreviation?: string; name?: string } | undefined) =>
  /^unspecified/i.test(position?.name ?? '');

const orNull = (value: string | undefined) => (value && value.trim() !== '' ? value : null);

export function mapRoster(options: {
  athletes: readonly unknown[];
  teamId: string;
  sport: Sport;
  season: string;
  fetchedAt: string;
}): { players: Player[]; skipped: number } {
  const players: Player[] = [];
  let skipped = 0;
  for (const raw of flatten(options.athletes)) {
    const parsed = EspnAthlete.safeParse(raw);
    if (!parsed.success) {
      skipped++;
      continue;
    }
    const a = parsed.data;
    const name = splitName(a);
    const player = {
      // The ESPN athlete id keeps a player's id stable when a jersey number changes.
      id: `${options.teamId}-${options.sport}-${a.id}`,
      teamId: options.teamId,
      sport: options.sport,
      season: options.season,
      firstName: name.first,
      lastName: name.last,
      displayName: a.displayName,
      jersey: orNull(a.jersey),
      position: isUnspecified(a.position) ? null : orNull(a.position?.abbreviation),
      classYear: orNull(a.experience?.abbreviation),
      hometown: orNull(a.birthPlace?.displayText),
      height: orNull(a.displayHeight),
      // Where ESPN keeps the photo. The headshot step downloads it and makes the cutout.
      headshot: a.headshot?.href
        ? { cutout: null, original: a.headshot.href, source: 'espn' }
        : { cutout: null, original: null, source: null },
      prov: { source: 'espn' as const, fetchedAt: options.fetchedAt },
    };
    // One player the schema rejects is skipped and counted, never allowed to fail the whole run.
    const checked = Player.safeParse(player);
    if (checked.success) players.push(checked.data);
    else skipped++;
  }
  return { players, skipped };
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// People ESPN lists twice on one roster: the same name, or one entry that is only an initial
// and the last name ("K. Aikey" and "Kelsey Aikey"). ESPN does this on rosters it has not
// cleaned up, such as a spring sport's before its season. Returns each pair once.
export function duplicatePlayers(players: readonly Player[]): [Player, Player][] {
  const pairs: [Player, Player][] = [];
  const sorted = [...players].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (!a || !b) continue;
      if (clean(a.displayName) === clean(b.displayName)) {
        pairs.push([a, b]);
        continue;
      }
      const sameLast = clean(a.lastName) === clean(b.lastName) && clean(a.lastName) !== '';
      const first = (p: Player) => clean(p.firstName);
      const initialOf = (short: Player, full: Player) =>
        first(short).replace(/ /g, '').length === 1 && first(full).startsWith(first(short));
      if (sameLast && (initialOf(a, b) || initialOf(b, a))) pairs.push([a, b]);
    }
  }
  return pairs;
}
