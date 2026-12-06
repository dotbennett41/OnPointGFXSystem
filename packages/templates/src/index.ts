import type { AnyTemplate } from './contract.ts';
import { finalScore } from './final-score/index.ts';
import { lowerThirdName } from './lower-third-name/index.ts';
import { standings } from './standings/index.ts';

export * from './contract.ts';
export * from './lint.ts';
export { FinalScoreData, finalScore, finalScoreFromGame } from './final-score/index.ts';
export { statusLabel, formatWhen } from './final-score/from-schema.ts';
export { LowerThirdNameData, lowerThirdName } from './lower-third-name/index.ts';
export { StandingsData, standings, standingsFromTable } from './standings/index.ts';

/** Every template by id. The output page looks a take up here. */
export const templates: Readonly<Record<string, AnyTemplate>> = {
  [finalScore.manifest.id]: finalScore as unknown as AnyTemplate,
  [lowerThirdName.manifest.id]: lowerThirdName as unknown as AnyTemplate,
  [standings.manifest.id]: standings as unknown as AnyTemplate,
};
