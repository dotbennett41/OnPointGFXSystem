import type { Graphic, LayerName } from '@extra-point/messaging';
import { manifests } from '@extra-point/templates/src/data.ts';
import { homeTeamId, type RundownEnv } from './env.ts';
import { isBlank, type RundownItem } from './item.ts';
import { KINDS } from './kinds.ts';

// Turns a rundown item into what the Rundown screen shows (a status, the reasons, a title) and what
// Live takes to air (a graphic). Nothing here touches the page. Every outcome carries a sentence a
// producer can act on.
//
//   ready    drawn with everything it has
//   warning  drawn, but an optional piece is missing and the template falls back (no logo, no photo,
//            no team colors, a note on the card, typed text longer than the template likes)
//   blocked  not drawn: required data is missing or the builder could not make sense of the item

export type ItemStatus = 'ready' | 'warning' | 'blocked';

export interface Reason {
  level: 'warning' | 'blocked';
  text: string;
}

export interface ResolvedItem {
  itemId: string;
  status: ItemStatus;
  reasons: Reason[];
  /** For the rundown list. */
  title: string;
  /** Which layer it goes on. Null only for a template that does not exist. */
  layer: LayerName | null;
  /** Null when blocked, and for a Blank item, which draws nothing. */
  graphic: Graphic | null;
  /** A Blank item: taking it clears the screen. */
  blank: boolean;
}

const blocked = (item: RundownItem, title: string, layer: LayerName | null, text: string) =>
  ({
    itemId: item.id,
    status: 'blocked',
    reasons: [{ level: 'blocked', text }],
    title,
    layer,
    graphic: null,
    blank: false,
  }) satisfies ResolvedItem;

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** What the data is missing that a template covers with a fallback, in plain words. */
function missingPieces(data: unknown, env: RundownEnv): string[] {
  const found = new Set<string>();
  const homeSchool = env.season.teams[homeTeamId(env)]?.school;
  const walk = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isObject(node)) return;
    const looksLikeTeam = 'abbrev' in node && 'colors' in node && typeof node['name'] === 'string';
    if (looksLikeTeam) {
      const name = node['name'] as string;
      if (node['logo'] === null) found.add(`${name} has no logo`);
      const colors = node['colors'];
      if (isObject(colors) && colors['primary'] === null) found.add(`${name} has no team colors`);
    }
    const looksLikePlayer =
      'headshot' in node && 'team' in node && typeof node['name'] === 'string';
    if (looksLikePlayer && node['headshot'] === null) {
      const team = node['team'];
      // Opponents have no photos by design. Only a home-team player without one is a gap.
      if (isObject(team) && team['name'] === homeSchool) found.add(`${node['name']} has no photo`);
    }
    for (const value of Object.values(node)) walk(value);
  };
  walk(data);
  return [...found];
}

export function resolveItem(item: RundownItem, env: RundownEnv): ResolvedItem {
  if (isBlank(item))
    return {
      itemId: item.id,
      status: 'ready',
      reasons: [],
      title: 'Blank',
      layer: null,
      graphic: null,
      blank: true,
    };
  const kind = KINDS[item.template];
  const manifest = manifests[item.template];
  if (!kind || !manifest)
    return blocked(
      item,
      'Unknown template',
      null,
      `There is no template called “${item.template}”.`,
    );
  const layer = manifest.layer;

  const parsedParams = kind.params.safeParse(item.params);
  if (!parsedParams.success)
    return blocked(
      item,
      kind.label,
      layer,
      `This item’s choices are damaged (${parsedParams.error.issues[0]?.path.join('.') || 'options'}). Delete it and add it again.`,
    );
  const params = parsedParams.data;
  const title = (() => {
    try {
      return kind.title(item, params, env);
    } catch {
      return kind.label;
    }
  })();

  if (kind.needsSport && (!item.sport || !env.sports[item.sport]))
    return blocked(item, title, layer, 'Pick a sport for this item.');

  let data: unknown;
  try {
    data = kind.build(item, params, env);
  } catch (error) {
    return blocked(item, title, layer, error instanceof Error ? error.message : String(error));
  }

  // A full-screen graphic is drawn on its sport's background (the theme says which sports have one).
  // The sport is the item's, so no template's own data builder has to carry it.
  if (isObject(data) && layer === 'full' && item.sport && !('sport' in data))
    data['sport'] = item.sport;

  // Pieces the producer turned off. Only top-level optional fields, so a typo cannot cut into
  // something the template needs.
  if (isObject(data)) {
    for (const field of item.hidden) {
      if (manifest.optional.includes(field) && field in data) data[field] = null;
    }
  }

  const checked = kind.dataSchema.safeParse(data);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    const where = issue?.path.join('.') || 'the data';
    return blocked(
      item,
      title,
      layer,
      /^(name|topic|text)$/.test(where)
        ? 'Type the text first.'
        : `Its data is incomplete (${where}: ${issue?.message ?? 'invalid'}).`,
    );
  }

  const reasons: Reason[] = [];
  for (const text of missingPieces(checked.data, env)) reasons.push({ level: 'warning', text });
  const note = isObject(checked.data) ? checked.data['note'] : null;
  if (typeof note === 'string' && note) reasons.push({ level: 'warning', text: note });
  for (const field of manifest.editable) {
    const typed = item.text[field.field] ?? '';
    if (typed.length > field.softMaxChars)
      reasons.push({
        level: 'warning',
        text: `${field.label} is ${typed.length} characters; over ${field.softMaxChars} it shrinks or switches to a shorter form.`,
      });
  }

  return {
    itemId: item.id,
    status: reasons.length > 0 ? 'warning' : 'ready',
    reasons,
    title,
    layer,
    graphic: {
      id: `${item.template}:${item.id}`,
      template: item.template,
      data: checked.data as Graphic['data'],
      // Only what the producer chose goes on air: Auto sends nothing and the theme decides.
      ...(item.motion && (item.motion.enter || item.motion.exit) ? { motion: item.motion } : {}),
    },
    blank: false,
  };
}

/** Counts for the rundown header: how many are ready, have warnings, or are blocked. */
export function summarize(resolved: readonly ResolvedItem[]) {
  return {
    ready: resolved.filter((r) => r.status === 'ready').length,
    warning: resolved.filter((r) => r.status === 'warning').length,
    blocked: resolved.filter((r) => r.status === 'blocked').length,
  };
}
