// The parts of this package that need no DOM and no stylesheet: each template's data shape and the
// functions that build it from schema entities. The control app imports from here, so it does not
// carry template HTML and CSS it never draws.
export { FinalScoreData } from './final-score/data.ts';
export { finalScoreFromGame, statusLabel, formatWhen } from './final-score/from-schema.ts';
export type { FinalScoreInput } from './final-score/from-schema.ts';
export { LowerThirdNameData } from './lower-third-name/data.ts';
export { TemplateManifest } from './contract.ts';
