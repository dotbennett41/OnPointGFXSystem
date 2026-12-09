import type { Team } from '@extra-point/schema';
import { teamLookFromTeam, type AssetUrl } from '../shared/data.ts';
import type { LowerThirdNameData } from './data.ts';

// Turns the producer's name, title and an optional team into the template's data. Runs in the control app.

export interface NameInput {
  name: string;
  title?: string | null;
  team?: Team | null;
  assetUrl?: AssetUrl;
}

export function nameFromInput(input: NameInput): LowerThirdNameData {
  const title = input.title?.trim();
  return {
    name: input.name.trim(),
    title: title ? title : null,
    team: input.team ? teamLookFromTeam(input.team, input.assetUrl) : null,
  };
}
