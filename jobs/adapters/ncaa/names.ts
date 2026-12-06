import type { Team } from '@extra-point/schema';

// NCAA.com prints school names its own way: "Western Ky.", "Middle Tenn.", "Missouri St.".
// This turns both spellings into one comparable form.
const WORDS: Record<string, string> = {
  st: 'state',
  ky: 'kentucky',
  tenn: 'tennessee',
  fla: 'florida',
  ga: 'georgia',
  ill: 'illinois',
  mich: 'michigan',
  miss: 'mississippi',
  ark: 'arkansas',
  ala: 'alabama',
  caro: 'carolina',
  intl: 'international',
  univ: 'university',
  cent: 'central',
  mt: 'mount',
  ft: 'fort',
};

export function normalizeSchool(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’.]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((word) => WORDS[word] ?? word)
    .join(' ');
}

/**
 * Our team id for a school name as ncaa.com prints it, or null. A hand-kept alias
 * (config/teams.json, ncaaNames) wins, then the name is compared with each team's school name,
 * short name and abbreviation.
 */
export function matchNcaaTeam(
  ncaaName: string,
  teams: readonly Team[],
  aliases: Readonly<Record<string, string>> = {},
): string | null {
  const alias = aliases[ncaaName];
  if (alias) return alias;
  const wanted = normalizeSchool(ncaaName);
  // The full school name is the most reliable, so it is tried before the
  // short name and the abbreviation. Within a tier, two schools with one
  // name cannot be told apart, so neither is guessed.
  const tiers: Array<(team: Team) => string> = [
    (team) => team.school,
    (team) => team.shortName,
    (team) => team.abbrev,
  ];
  for (const field of tiers) {
    const found = teams.filter((team) => normalizeSchool(field(team)) === wanted);
    if (found.length === 1) return found[0]?.id ?? null;
    if (found.length > 1) return null;
  }
  return null;
}
