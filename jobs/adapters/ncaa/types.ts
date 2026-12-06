import { z } from 'zod';

// ncaa-api's standings: one table per conference, values as strings, column names as ncaa.com
// prints them. Only the columns we read are checked, so a new column is not a failure.
export const NcaaStandingRow = z.object({
  School: z.string().min(1),
  'Conference W': z.string(),
  'Conference L': z.string(),
  'Overall W': z.string(),
  'Overall L': z.string(),
  'Overall STREAK': z.string().optional(),
});
export type NcaaStandingRow = z.infer<typeof NcaaStandingRow>;

export const NcaaStandingsResponse = z.object({
  updated: z.string().optional(),
  data: z.array(
    z.object({
      conference: z.string(),
      // Rows are checked one at a time, so one odd row does not lose the table.
      standings: z.array(z.unknown()),
    }),
  ),
});
