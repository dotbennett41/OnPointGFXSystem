import type { AnyTemplate } from './contract.ts';
import { finalScore } from './final-score/index.ts';
import { lowerThirdName } from './lower-third-name/index.ts';
import { aroundTheConference } from './around-the-conference/index.ts';
import { standings } from './standings/index.ts';
import { upcomingSchedule } from './upcoming-schedule/index.ts';
import { lowerThirdTopic } from './lower-third-topic/index.ts';
import { cornerBug } from './corner-bug/index.ts';
import { fullScreenText } from './full-screen-text/index.ts';
import { playerCard } from './player-card/index.ts';
import { headToHead } from './head-to-head/index.ts';
import { statLeaders } from './stat-leaders/index.ts';
import { matchupPreview } from './matchup-preview/index.ts';

export * from './contract.ts';
export * from './lint.ts';
export { FinalScoreData, finalScore, finalScoreFromGame } from './final-score/index.ts';
export { statusLabel, formatWhen } from './final-score/from-schema.ts';
export { LowerThirdNameData, lowerThirdName } from './lower-third-name/index.ts';
export { StandingsData, standings, standingsFromTable } from './standings/index.ts';
export { AroundData, aroundFromGames, aroundTheConference } from './around-the-conference/index.ts';
export { ScheduleData, scheduleFromGames, upcomingSchedule } from './upcoming-schedule/index.ts';
export { LowerThirdTopicData, lowerThirdTopic } from './lower-third-topic/index.ts';
export { topicFromInput } from './lower-third-topic/from-schema.ts';
export { CornerBugData, cornerBug } from './corner-bug/index.ts';
export { FullScreenTextData, fullScreenText } from './full-screen-text/index.ts';
export { textFromInput } from './full-screen-text/from-schema.ts';
export { PlayerCardData, playerCard } from './player-card/index.ts';
export {
  gameCaption,
  playerCardFromContext,
  playerCardFromParts,
} from './player-card/from-schema.ts';
export * from './shared/stats.ts';
export { HeadToHeadData, headToHead } from './head-to-head/index.ts';
export { headToHeadFromContext, headToHeadFromParts } from './head-to-head/from-schema.ts';
export { LeadersData, statLeaders } from './stat-leaders/index.ts';
export { leadersFromParts, leadersFromSnapshot } from './stat-leaders/from-schema.ts';
export { MatchupData, matchupPreview } from './matchup-preview/index.ts';
export { matchupFromContext, matchupFromParts, teamLeader } from './matchup-preview/from-schema.ts';
export { pickPlayerStats } from './player-card/from-schema.ts';

/** Every template by id. The output page looks a take up here. */
export const templates: Readonly<Record<string, AnyTemplate>> = {
  [finalScore.manifest.id]: finalScore as unknown as AnyTemplate,
  [lowerThirdName.manifest.id]: lowerThirdName as unknown as AnyTemplate,
  [standings.manifest.id]: standings as unknown as AnyTemplate,
  [aroundTheConference.manifest.id]: aroundTheConference as unknown as AnyTemplate,
  [upcomingSchedule.manifest.id]: upcomingSchedule as unknown as AnyTemplate,
  [lowerThirdTopic.manifest.id]: lowerThirdTopic as unknown as AnyTemplate,
  [cornerBug.manifest.id]: cornerBug as unknown as AnyTemplate,
  [fullScreenText.manifest.id]: fullScreenText as unknown as AnyTemplate,
  [playerCard.manifest.id]: playerCard as unknown as AnyTemplate,
  [headToHead.manifest.id]: headToHead as unknown as AnyTemplate,
  [statLeaders.manifest.id]: statLeaders as unknown as AnyTemplate,
  [matchupPreview.manifest.id]: matchupPreview as unknown as AnyTemplate,
};
