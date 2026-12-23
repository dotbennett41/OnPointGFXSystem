import type { Sport, Team } from '@extra-point/schema';
import type { EspnLogo, EspnTeamResponse } from '../adapters/espn/types.ts';
import type { TeamConfig } from '../shared/config.ts';

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Our id for an ESPN team, in this order:
//   1. a hand-kept pin in config/teams.json
//   2. a team already in the season data with the same ESPN id for this sport
//   3. a team already in the season data with the same school name (this is how a school
//      keeps one id across sports, because ESPN's ids differ per sport)
//   4. a new id made from the school name, numbered if that id is taken by a different school
// Once an id is written to the season data it never changes.
export function assignTeamId(
  espn: EspnTeamResponse['team'],
  sport: Sport,
  existing: Readonly<Record<string, Team>>,
  config: TeamConfig,
): { id: string; isNew: boolean } {
  const pinned = config.pins[`${sport}:${espn.id}`];
  if (pinned) return { id: pinned, isNew: existing[pinned] === undefined };

  for (const team of Object.values(existing)) {
    if (team.sourceIds[sport]?.espn === espn.id) return { id: team.id, isNew: false };
  }

  const school = espn.location ?? espn.displayName;
  const base = slugify(school);
  const sameSchool = Object.values(existing).find((t) => slugify(t.school) === base);
  if (sameSchool) return { id: sameSchool.id, isNew: false };

  const taken = new Set([...Object.keys(existing), ...Object.values(config.pins)]);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return { id, isNew: true };
}

// ESPN lists many logo variants. "default" suits light backgrounds, "dark" suits dark ones.
export function pickLogos(logos: readonly EspnLogo[] | undefined): {
  primary: EspnLogo | null;
  onDark: EspnLogo | null;
} {
  const withRel = (rel: string) => logos?.find((l) => l.rel?.includes(rel)) ?? null;
  return { primary: withRel('default'), onDark: withRel('dark') };
}

const HEX = /^[0-9a-fA-F]{6}$/;
const color = (value: string | undefined) =>
  value && HEX.test(value) ? value.toLowerCase() : null;

export function buildTeam(options: {
  espn: EspnTeamResponse['team'];
  id: string;
  sport: Sport;
  existing: Team | undefined;
  conference: string | null;
  config: TeamConfig;
  fetchedAt: string;
  logoPaths: { primary: string | null; onDark: string | null };
}): Team {
  const { espn, id, sport, existing, config } = options;
  const school = espn.location ?? espn.displayName;
  const names = config.names[id];
  const colors = config.colors[id];
  return {
    id,
    school,
    shortName: names?.shortName ?? existing?.shortName ?? espn.shortDisplayName ?? school,
    abbrev:
      names?.abbrev ?? existing?.abbrev ?? espn.abbreviation ?? school.slice(0, 4).toUpperCase(),
    mascot: names?.mascot ?? existing?.mascot ?? espn.name ?? null,
    conference: options.conference ?? existing?.conference ?? null,
    colors: {
      primary: colors?.primary ?? color(espn.color),
      secondary: colors?.secondary ?? color(espn.alternateColor),
    },
    logos: {
      primary: options.logoPaths.primary ?? existing?.logos.primary ?? null,
      onDark: options.logoPaths.onDark ?? existing?.logos.onDark ?? null,
      onLight: existing?.logos.onLight ?? null,
      onColor: existing?.logos.onColor ?? null,
    },
    sourceIds: {
      ...existing?.sourceIds,
      [sport]: {
        espn: espn.id,
        ncaa: existing?.sourceIds[sport]?.ncaa ?? null,
        sidearm: existing?.sourceIds[sport]?.sidearm ?? null,
      },
    },
    prov: { source: 'espn', fetchedAt: options.fetchedAt },
  };
}
