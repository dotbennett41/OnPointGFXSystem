import type { Player, Sport } from '@extra-point/schema';
import { EspnAthlete } from '../adapters/espn/types.ts';

// Basketball rosters are a flat list. Football rosters are groups with an "items" list.
function flatten(entries: readonly unknown[]): unknown[] {
  return entries.flatMap((entry) => {
    if (typeof entry === 'object' && entry !== null && 'items' in entry) {
      const items = (entry as { items: unknown }).items;
      return Array.isArray(items) ? items : [];
    }
    return [entry];
  });
}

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
    players.push({
      // The ESPN athlete id keeps a player's id stable when a jersey number changes.
      id: `${options.teamId}-${options.sport}-${a.id}`,
      teamId: options.teamId,
      sport: options.sport,
      season: options.season,
      firstName: a.firstName,
      lastName: a.lastName,
      displayName: a.displayName,
      jersey: orNull(a.jersey),
      position: orNull(a.position?.abbreviation),
      classYear: orNull(a.experience?.abbreviation),
      hometown: orNull(a.birthPlace?.displayText),
      height: orNull(a.displayHeight),
      // Headshots are downloaded and cut out in Phase 2.
      headshot: { cutout: null, original: null, source: null },
      prov: { source: 'espn', fetchedAt: options.fetchedAt },
    });
  }
  return { players, skipped };
}
