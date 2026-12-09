import { teams, type TemplateCase } from '../case-data.ts';
import { topicFromInput } from './from-schema.ts';

// Edge cases for template 3.

const t = (id: string) => teams[id]!;
const make = (
  id: string,
  topic: string,
  team: string | null,
  label: string | null = null,
): TemplateCase => ({
  id,
  template: 'lower-third-topic',
  data: topicFromInput({ topic, label, team: team ? t(team) : null }),
});

export const topicCases: TemplateCase[] = [
  make('with-team', 'Hilltoppers open conference play', 'wku'),
  make('with-team-and-label', 'WKU hosts UAB on Saturday, 6 p.m. CT', 'wku', 'Next up'),
  make(
    'very-long-label',
    'Season preview',
    'liberty',
    'A label that the producer typed far too long for the line',
  ),
  make('no-team', 'Around the horn: week 14', null),
  make(
    'two-lines',
    "How the Hilltoppers' defense held Liberty to 12 points in the second half",
    'liberty',
  ),
  make(
    'very-long-topic',
    'A very long topic that the producer typed without looking at how much room a lower third has for it on air tonight',
    'mtsu',
  ),
  make('longest-school-color', 'Final four-game road trip', 'fiu'),
  make('no-logo-no-colors', 'Transfer portal watch', 'plain'),
  make('broken-logo', 'Season preview', 'broken'),
  make('accents', 'Análisis: ¿Quién ganará la conferencia?', 'swap'),
];
