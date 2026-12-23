import { z } from 'zod';
import { Sport, type Player, type Team } from '@extra-point/schema';

// Pieces of data shape that more than one template uses. Like every template's data, they are
// self-contained: the control app builds them from schema entities, and the output page draws
// them from a message alone.

export const nullableText = z
  .string()
  .nullable()
  .default(null)
  .transform((s) => (s && s.trim() !== '' ? s.trim() : null));

/**
 * The sport a full-screen graphic is for. The stage uses it to pick the background (the theme says
 * which sports have a picture), so it is optional: a graphic with no sport sits on the flat color.
 */
export const backgroundSport = Sport.nullable().optional();

export const hex = z
  .string()
  .regex(/^#?[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/)
  .nullable()
  .default(null);

/** What a template needs to draw a team: names, logo and colors. */
export const TeamLook = z.object({
  /** School name, the first thing drawn. */
  name: z.string().min(1),
  shortName: nullableText,
  abbrev: z.string().min(1),
  logo: nullableText,
  logoOnDark: nullableText,
  /** Drawn on the team's own color instead of `logo`, for a logo that would vanish on it. */
  logoOnColor: nullableText,
  colors: z.object({ primary: hex, secondary: hex }).default({ primary: null, secondary: null }),
});
export type TeamLook = z.infer<typeof TeamLook>;

/** What a template needs to draw a player: name, number, a cutout if there is one, and the team. */
export const PlayerLook = z.object({
  name: z.string().min(1),
  /** "B. Featherstone": used when the full name does not fit. */
  shortName: nullableText,
  /** A string, because jerseys can be "00". */
  number: nullableText,
  position: nullableText,
  classYear: nullableText,
  /** The cutout's URL. Null for players with no photo, which is most opponents. */
  headshot: nullableText,
  team: TeamLook,
});
export type PlayerLook = z.infer<typeof PlayerLook>;

/** Typed by the producer, never from data. Empty means no band is drawn. */
export const Headline = nullableText;

export type AssetUrl = (path: string) => string;
const same: AssetUrl = (path) => path;

export function teamLookFromTeam(team: Team, assetUrl: AssetUrl = same): TeamLook {
  return {
    name: team.school,
    shortName: team.shortName,
    abbrev: team.abbrev,
    logo: team.logos.primary ? assetUrl(team.logos.primary) : null,
    logoOnDark: team.logos.onDark ? assetUrl(team.logos.onDark) : null,
    logoOnColor: team.logos.onColor ? assetUrl(team.logos.onColor) : null,
    colors: team.colors,
  };
}

/** "Bartholomew Featherstone" to "B. Featherstone". */
function initialAndSurname(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name.trim();
  return `${(parts[0] ?? '').charAt(0)}. ${parts.slice(1).join(' ')}`;
}

export function playerLookFromPlayer(
  player: Player,
  team: Team,
  assetUrl: AssetUrl = same,
): PlayerLook {
  return {
    name: player.displayName,
    shortName: initialAndSurname(player.displayName),
    number: player.jersey,
    position: player.position,
    classYear: player.classYear,
    headshot: player.headshot.cutout ? assetUrl(player.headshot.cutout) : null,
    team: teamLookFromTeam(team, assetUrl),
  };
}

export const winLoss = (w: { wins: number; losses: number; ties: number | null }): string =>
  w.ties === null ? `${w.wins}-${w.losses}` : `${w.wins}-${w.losses}-${w.ties}`;
