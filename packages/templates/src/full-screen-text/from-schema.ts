import type { Team } from '@extra-point/schema';
import { teamLookFromTeam, type AssetUrl } from '../shared/data.ts';
import type { FullScreenTextData } from './data.ts';

// Turns the producer's text and an optional team into the template's data. Runs in the control app.

export interface TextInput {
  kind: FullScreenTextData['kind'];
  text: string;
  attribution?: string | null;
  team?: Team | null;
  assetUrl?: AssetUrl;
}

export function textFromInput(input: TextInput): FullScreenTextData {
  return {
    kind: input.kind,
    text: input.text.trim(),
    attribution: input.attribution?.trim() || null,
    team: input.team ? teamLookFromTeam(input.team, input.assetUrl) : null,
  };
}
