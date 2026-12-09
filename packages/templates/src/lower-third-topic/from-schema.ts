import type { Team } from '@extra-point/schema';
import { teamLookFromTeam, type AssetUrl } from '../shared/data.ts';
import type { LowerThirdTopicData } from './data.ts';

// Turns the producer's topic and an optional team into the template's data. Runs in the control app.

export interface TopicInput {
  topic: string;
  label?: string | null;
  team?: Team | null;
  assetUrl?: AssetUrl;
}

export function topicFromInput(input: TopicInput): LowerThirdTopicData {
  return {
    topic: input.topic.trim(),
    label: input.label?.trim() ? input.label.trim() : null,
    team: input.team ? teamLookFromTeam(input.team, input.assetUrl) : null,
  };
}
