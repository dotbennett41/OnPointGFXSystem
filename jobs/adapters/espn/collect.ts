import type { Game, Sport, TeamRecord } from '@extra-point/schema';
import type { Client } from '../shared/http.ts';
import { scheduleUrl, scoreboardUrl, teamUrl, type EspnSport } from './endpoints.ts';
import { mapEvent, mapRecord, type MapContext } from './map.ts';
import { EspnEventList, EspnTeamResponse } from './types.ts';

export class AdapterError extends Error {
  readonly endpoint: string;
  constructor(endpoint: string, message: string) {
    super(`ESPN ${endpoint}: ${message}`);
    this.name = 'AdapterError';
    this.endpoint = endpoint;
  }
}

export function parseOrThrow<T>(
  schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: Error } },
  raw: unknown,
  endpoint: string,
): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AdapterError(
      endpoint,
      `response shape changed. ${result.error.message.slice(0, 300)}`,
    );
  }
  return result.data;
}

export interface CollectOptions {
  sport: EspnSport & Sport;
  homeEspnId: string;
  /** ESPN team id to our id, for every team that may appear. */
  crosswalk: Readonly<Record<string, string>>;
  /** ESPN's conference group id, for example '11' for Conference USA. */
  conferenceGroupId: string;
  /** Days to read from the conference scoreboard, as YYYYMMDD. */
  scoreboardDates: readonly string[];
  fetchedAt: string;
  hasTies?: boolean;
}

export interface CollectResult {
  games: Record<string, Game>;
  /** ESPN's event id for each game, which is how its box score is asked for. */
  eventIds: Record<string, string>;
  records: TeamRecord[];
  /** Teams in the home team's own schedule that are not in the crosswalk. Their games are left out. */
  unmapped: { espnId: string; name: string }[];
  /** Conference scoreboard games left out because a team is outside the crosswalk, such as a
   *  conference member's non-conference opponent. Expected, so it is a count, not a warning. */
  outOfScope: number;
  warnings: string[];
}

// Everything the weekly pull needs from ESPN for one sport. A failure on one team or one
// day becomes a warning and the rest continues. Only the home team's schedule is required:
// without it there is nothing to show, so that failure is thrown for the job to report.
export async function collect(client: Client, options: CollectOptions): Promise<CollectResult> {
  const warnings: string[] = [];
  const records: TeamRecord[] = [];
  const groupOf: Record<string, string> = {};

  // 1. Team pages: records, and which conference each team is in.
  for (const [espnId, ourId] of Object.entries(options.crosswalk)) {
    const endpoint = teamUrl(options.sport, espnId);
    try {
      const team = parseOrThrow(EspnTeamResponse, await client.getJson(endpoint), endpoint);
      if (team.team.groups) groupOf[ourId] = team.team.groups.id;
      const record = mapRecord(
        team,
        ourId,
        options.sport,
        options.fetchedAt,
        options.hasTies ?? false,
      );
      // A team with no record is left out. The weekly rules decide whether that matters.
      if (record) records.push(record);
    } catch (error) {
      warnings.push(`Team ${ourId} (ESPN ${espnId}) failed: ${(error as Error).message}`);
    }
  }

  const ctx: MapContext = {
    sport: options.sport,
    crosswalk: options.crosswalk,
    groupOf,
    fetchedAt: options.fetchedAt,
  };
  const games: Record<string, Game> = {};
  const eventIds: Record<string, string> = {};
  const unmapped = new Map<string, string>();
  let outOfScope = 0;

  function addEvents(raw: unknown, endpoint: string, fromHomeSchedule: boolean): void {
    const list = parseOrThrow(EspnEventList, raw, endpoint);
    for (const event of list.events) {
      const result = mapEvent(event, ctx);
      if (result.kind === 'game') {
        games[result.game.id] = result.game;
        eventIds[result.game.id] = event.id;
      } else if (fromHomeSchedule) for (const t of result.teams) unmapped.set(t.espnId, t.name);
      else outOfScope++;
    }
  }

  // 2. The home team's full schedule. Required.
  const scheduleEndpoint = scheduleUrl(options.sport, options.homeEspnId);
  addEvents(await client.getJson(scheduleEndpoint), scheduleEndpoint, true);

  // 3. The conference scoreboard, one request per day. It adds line scores and covers games
  //    that do not involve the home team. It replaces the schedule's copy of the same game.
  for (const date of options.scoreboardDates) {
    const endpoint = scoreboardUrl(options.sport, date, options.conferenceGroupId);
    try {
      addEvents(await client.getJson(endpoint), endpoint, false);
    } catch (error) {
      warnings.push(`Scoreboard ${date} failed: ${(error as Error).message}`);
    }
  }

  return {
    games,
    eventIds,
    records,
    unmapped: [...unmapped].map(([espnId, name]) => ({ espnId, name })),
    outOfScope,
    warnings,
  };
}
