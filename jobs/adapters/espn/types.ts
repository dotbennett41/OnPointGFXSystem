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
  // False when ESPN has not set a start time yet.
  timeValid: z.boolean().optional(),
});

export const EspnEvent = z.object({
  id: z.string(),
  date: z.string(),
  competitions: z.array(Competition).min(1),
});
export type EspnEvent = z.infer<typeof EspnEvent>;

export const EspnEventList = z.object({ events: z.array(EspnEvent) });

const EspnLogo = z.object({
  href: z.string(),
  width: z.number().optional(),
  rel: z.array(z.string()).optional(),
  lastUpdated: z.string().optional(),
});
export type EspnLogo = z.infer<typeof EspnLogo>;

export const EspnTeamResponse = z.object({
  team: z.object({
    id: z.string(),
    displayName: z.string(),
    location: z.string().optional(),
    name: z.string().optional(),
    shortDisplayName: z.string().optional(),
    nickname: z.string().optional(),
    abbreviation: z.string().optional(),
    color: z.string().optional(),
    alternateColor: z.string().optional(),
    logos: z.array(EspnLogo).optional(),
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

// Conference membership: the teams ESPN lists in a conference's standings.
export const EspnStandingsResponse = z.object({
  name: z.string().optional(),
  standings: z.object({ entries: z.array(z.object({ team: EspnTeamRef })) }),
});

// The core API's list of a conference's teams. Only the team ids in the links are used.
export const EspnGroupTeams = z.object({
  count: z.number(),
  items: z.array(z.object({ $ref: z.string() })),
});

// A roster is a flat list of athletes in basketball and groups of athletes in football.
// Athletes are checked one at a time, so one odd player does not lose the whole roster.
export const EspnRosterResponse = z.object({
  athletes: z.array(z.unknown()),
  // The season the roster belongs to. Before a new season is posted ESPN keeps serving last
  // season's roster under its own year.
  season: z.object({ year: z.number(), displayName: z.string().optional() }).optional(),
});

export const EspnAthlete = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  displayName: z.string(),
  jersey: z.string().optional(),
  displayHeight: z.string().optional(),
  position: z
    .object({ abbreviation: z.string().optional(), name: z.string().optional() })
    .optional(),
  experience: z.object({ abbreviation: z.string().optional() }).optional(),
  birthPlace: z.object({ displayText: z.string().optional() }).optional(),
  headshot: z.object({ href: z.string().optional() }).optional(),
});
export type EspnAthlete = z.infer<typeof EspnAthlete>;

// One player's season statistics from the core API. Categories group the stats; a stat is found
// by category and name, and a missing one is simply absent.
export const EspnAthleteStats = z.object({
  splits: z.object({
    categories: z.array(
      z.object({
        name: z.string(),
        stats: z.array(z.object({ name: z.string(), value: z.number().nullable().optional() })),
      }),
    ),
  }),
});

// One game's box score. Basketball has one unnamed group per team; football has one named group
// per category (passing, rushing, receiving...). Each group has column labels, and each athlete's
// stats are strings in the same order. Athletes are checked one at a time by the mapper.
export const EspnBoxAthleteRow = z.object({
  athlete: z.object({
    id: z.string(),
    displayName: z.string(),
    firstName: z.string().optional(),
    lastName: z.string().optional(),
    jersey: z.string().optional(),
    position: z.object({ abbreviation: z.string().optional() }).optional(),
  }),
  stats: z.array(z.string()).optional(),
  didNotPlay: z.boolean().optional(),
});
export type EspnBoxAthleteRow = z.infer<typeof EspnBoxAthleteRow>;

export const EspnBoxScore = z.object({
  boxscore: z.object({
    // Missing before a game is played.
    players: z
      .array(
        z.object({
          team: z.object({ id: z.string(), displayName: z.string().optional() }),
          statistics: z.array(
            z.object({
              name: z.string().optional(),
              labels: z.array(z.string()),
              athletes: z.array(z.unknown()),
            }),
          ),
        }),
      )
      .optional(),
  }),
});
export type EspnBoxScore = z.infer<typeof EspnBoxScore>;
