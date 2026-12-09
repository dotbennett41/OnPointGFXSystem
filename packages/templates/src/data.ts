// The parts of this package that need no DOM and no stylesheet: each template's data shape and the
// functions that build it from schema entities. The control app imports from here, so it does not
// carry template HTML and CSS it never draws.
export { FinalScoreData } from './final-score/data.ts';
export { finalScoreFromGame, statusLabel, formatWhen } from './final-score/from-schema.ts';
export type { FinalScoreInput } from './final-score/from-schema.ts';
export { LowerThirdNameData } from './lower-third-name/data.ts';
export { nameFromInput } from './lower-third-name/from-schema.ts';
export { TemplateManifest } from './contract.ts';

// Every template's data shape and builder, so the control app builds any item without loading
// template HTML or CSS.
export { AroundData } from './around-the-conference/data.ts';
export { aroundFromGames } from './around-the-conference/from-schema.ts';
export { CornerBugData } from './corner-bug/data.ts';
export { FullScreenTextData } from './full-screen-text/data.ts';
export { textFromInput } from './full-screen-text/from-schema.ts';
export { HeadToHeadData } from './head-to-head/data.ts';
export { headToHeadFromContext } from './head-to-head/from-schema.ts';
export { LowerThirdTopicData } from './lower-third-topic/data.ts';
export { topicFromInput } from './lower-third-topic/from-schema.ts';
export { MatchupData } from './matchup-preview/data.ts';
export { matchupFromContext } from './matchup-preview/from-schema.ts';
export { PlayerCardData } from './player-card/data.ts';
export { playerCardFromContext } from './player-card/from-schema.ts';
export { StandingsData } from './standings/data.ts';
export { standingsFromTable } from './standings/from-schema.ts';
export { LeadersData } from './stat-leaders/data.ts';
export { leadersFromSnapshot } from './stat-leaders/from-schema.ts';
export { ScheduleData } from './upcoming-schedule/data.ts';
export { scheduleFromGames } from './upcoming-schedule/from-schema.ts';
export type { AssetUrl } from './shared/data.ts';
export type { CardStatsConfig } from './shared/stats.ts';

import aroundManifest from './around-the-conference/manifest.json' with { type: 'json' };
import cornerBugManifest from './corner-bug/manifest.json' with { type: 'json' };
import finalScoreManifest from './final-score/manifest.json' with { type: 'json' };
import fullScreenTextManifest from './full-screen-text/manifest.json' with { type: 'json' };
import headToHeadManifest from './head-to-head/manifest.json' with { type: 'json' };
import lowerThirdNameManifest from './lower-third-name/manifest.json' with { type: 'json' };
import lowerThirdTopicManifest from './lower-third-topic/manifest.json' with { type: 'json' };
import matchupManifest from './matchup-preview/manifest.json' with { type: 'json' };
import playerCardManifest from './player-card/manifest.json' with { type: 'json' };
import standingsManifest from './standings/manifest.json' with { type: 'json' };
import statLeadersManifest from './stat-leaders/manifest.json' with { type: 'json' };
import scheduleManifest from './upcoming-schedule/manifest.json' with { type: 'json' };
import { TemplateManifest } from './contract.ts';

/** Every template's manifest, parsed, by id. No DOM: the control app reads layers and editable text. */
export const manifests: Readonly<Record<string, TemplateManifest>> = Object.fromEntries(
  [
    aroundManifest,
    cornerBugManifest,
    finalScoreManifest,
    fullScreenTextManifest,
    headToHeadManifest,
    lowerThirdNameManifest,
    lowerThirdTopicManifest,
    matchupManifest,
    playerCardManifest,
    standingsManifest,
    statLeadersManifest,
    scheduleManifest,
  ].map((m) => {
    const parsed = TemplateManifest.parse(m);
    return [parsed.id, parsed];
  }),
);
