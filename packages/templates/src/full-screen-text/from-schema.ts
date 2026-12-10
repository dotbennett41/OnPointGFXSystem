import type { Player, Team } from '@extra-point/schema';
import { playerLookFromPlayer, teamLookFromTeam, type AssetUrl } from '../shared/data.ts';
import type { FullScreenTextData } from './data.ts';

// Turns the producer's text and an optional team or player into the template's data. Runs in the
// control app.

export interface TextInput {
  kind: FullScreenTextData['kind'];
  text: string;
  attribution?: string | null;
  team?: Team | null;
  /** A player and their team: the photo takes the place of the logo, and the name is the
   *  attribution unless something else was typed. */
  player?: { player: Player; team: Team } | null;
  assetUrl?: AssetUrl;
}

export function textFromInput(input: TextInput): FullScreenTextData {
  const player = input.player
    ? playerLookFromPlayer(input.player.player, input.player.team, input.assetUrl)
    : null;
  return {
    kind: input.kind,
    text: input.text.trim(),
    attribution: input.attribution?.trim() || player?.name || null,
    team: player ? player.team : input.team ? teamLookFromTeam(input.team, input.assetUrl) : null,
    player,
  };
}
