import { z } from 'zod';

// Only the parts of ESPN's responses we use. ESPN's API is undocumented and can change
// without notice, so every response is checked here and a changed shape fails loudly
// with the endpoint name instead of producing wrong graphics.

const Score = z.union([
  z.string(),
  z.number(),
  z.object({ value: z.number().optional(), displayValue: z.string().optional() }),
]);

const EspnTeamRef = z.object({
  id: z.string(),
  displayName: z.string(),
  location: z.string().optional(),
  abbreviation: z.string().optional(),
});

const Competitor = z.object({
  id: z.string(),
  homeAway: z.enum(['home', 'away']),
  score: Score.optional(),
  linescores: z.array(z.object({ value: z.number() })).optional(),
  team: EspnTeamRef,
});

const Competition = z.object({
  date: z.string(),
  status: z.object({
    type: z.object({ name: z.string(), state: z.string(), completed: z.boolean() }),
  }),
  competitors: z.array(Competitor).length(2),
  venue: z.object({ fullName: z.string().optional() }).optional(),
  broadcasts: z
    .array(z.object({ media: z.object({ shortName: z.string().optional() }).optional() }))
    .optional(),
  conferenceCompetition: z.boolean().optional(),
});

export const EspnEvent = z.object({
  id: z.string(),
  date: z.string(),
  competitions: z.array(Competition).min(1),
});
export type EspnEvent = z.infer<typeof EspnEvent>;

export const EspnEventList = z.object({ events: z.array(EspnEvent) });

export const EspnTeamResponse = z.object({
  team: z.object({
    id: z.string(),
    displayName: z.string(),
    groups: z.object({ id: z.string() }).optional(),
    record: z
      .object({
        items: z.array(
          z.object({
            type: z.string().optional(),
            stats: z.array(z.object({ name: z.string(), value: z.number() })),
          }),
        ),
      })
      .optional(),
  }),
});
export type EspnTeamResponse = z.infer<typeof EspnTeamResponse>;
