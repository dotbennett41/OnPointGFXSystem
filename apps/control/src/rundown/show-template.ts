import { z } from 'zod';
import { Sport } from '@extra-point/schema';
import { resolveItem } from './resolve.ts';
import type { RundownEnv } from './env.ts';
import { newBlank, newItem, type RundownItem } from './item.ts';
import { KINDS } from './kinds.ts';

// config/show-template.json seeds each new rundown with the standard segments, resolved for the
// current week. An entry marked `each: "sport"` is made once for every sport that has games in
// the snapshot. An entry that cannot be built this week is left out and listed, so the producer
// sees what is missing instead of getting a rundown with dead items. With `blanks`, each graphic is
// followed by a Blank, the same as adding one by hand; the corner bug has its own key and gets none.

export const ShowTemplate = z.object({
  version: z.literal(1),
  name: z.string().min(1),
  note: z.string().optional(),
  entries: z.array(
    z.object({
      template: z.string().min(1),
      each: z.literal('sport').optional(),
      sports: z.array(Sport).optional(),
      params: z.record(z.string(), z.unknown()).optional(),
      text: z.record(z.string(), z.string()).optional(),
    }),
  ),
});
export type ShowTemplate = z.infer<typeof ShowTemplate>;

export interface Seeded {
  items: RundownItem[];
  left: { template: string; sport: string | null; reason: string }[];
}

export function seedRundown(
  template: ShowTemplate,
  env: RundownEnv,
  newId: () => string,
  options: { blanks?: boolean } = {},
): Seeded {
  const withGames = new Set(Object.values(env.snapshot.games).map((g) => g.sport));
  const inSeason = (Object.keys(env.sports) as Sport[]).filter((s) => withGames.has(s));
  const items: RundownItem[] = [];
  const left: Seeded['left'] = [];

  for (const entry of template.entries) {
    const kind = KINDS[entry.template];
    if (!kind) {
      left.push({ template: entry.template, sport: null, reason: 'There is no such template.' });
      continue;
    }
    const sports: (Sport | null)[] = !kind.needsSport
      ? [null]
      : entry.sports
        ? entry.sports.filter((s) => withGames.has(s))
        : entry.each === 'sport'
          ? inSeason
          : [];
    if (kind.needsSport && sports.length === 0) {
      left.push({ template: entry.template, sport: null, reason: 'No sport has games this week.' });
      continue;
    }
    for (const sport of sports) {
      const item = newItem(
        newId(),
        entry.template,
        sport,
        { ...kind.defaults(env, sport), ...(entry.params ?? {}) },
        entry.text ?? {},
      );
      const resolved = resolveItem(item, env);
      // A blocked item for a reason that is the producer's to fill in (the name and text boxes of
      // a lower third) is still useful in the list. Anything else is data we do not have.
      const textOnly = !kind.needsSport;
      if (resolved.status === 'blocked' && !textOnly) {
        left.push({
          template: entry.template,
          sport,
          reason: resolved.reasons[0]?.text ?? 'Blocked',
        });
        continue;
      }
      items.push(item);
      if (options.blanks && item.template !== 'corner-bug') items.push(newBlank(newId()));
    }
  }
  return { items, left };
}
