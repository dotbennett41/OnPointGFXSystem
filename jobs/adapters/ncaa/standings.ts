import type { Team, WinLoss } from '@extra-point/schema';
import type { Client } from '../shared/http.ts';
import { ncaaStandingsUrl } from './endpoints.ts';
import { matchNcaaTeam } from './names.ts';
import { NcaaStandingRow, NcaaStandingsResponse } from './types.ts';

export class NcaaAdapterError extends Error {
  constructor(endpoint: string, message: string) {
    super(`NCAA ${endpoint}: ${message}`);
    this.name = 'NcaaAdapterError';
  }
}

export interface NcaaRow {
  teamId: string;
  overall: WinLoss;
  conference: WinLoss;
  /** "Won 2", as ncaa.com prints it. */
  streak: string | null;
}

export interface NcaaStandings {
  rows: NcaaRow[];
  /** School names ncaa.com printed that match no team. Add them to config/teams.json ncaaNames. */
  unmatched: string[];
  /** Rows that could not be read at all. */
  skipped: number;
  updated: string | null;
}

const count = (value: string): number | null => {
  const n = Number.parseInt(value, 10);
  return Number.isNaN(n) || n < 0 ? null : n;
};

// One conference's table from ncaa.com. Throws when the response is not the shape we know or the
// conference is not in it, so the caller can report that NCAA standings were not available.
export async function fetchNcaaStandings(
  client: Client,
  options: {
    base: string;
    /** ncaa.com's sport and division, for example "basketball-men/d1". */
    path: string;
    /** ncaa.com's name for the conference, for example "CUSA". */
    conference: string;
    teams: readonly Team[];
    aliases?: Readonly<Record<string, string>>;
  },
): Promise<NcaaStandings> {
  const endpoint = ncaaStandingsUrl(options.base, options.path);
  const parsed = NcaaStandingsResponse.safeParse(await client.getJson(endpoint));
  if (!parsed.success) {
    throw new NcaaAdapterError(
      endpoint,
      `response shape changed. ${parsed.error.message.slice(0, 300)}`,
    );
  }
  const table = parsed.data.data.find((d) => d.conference === options.conference);
  if (!table) {
    const names = parsed.data.data.map((d) => d.conference).join(', ');
    throw new NcaaAdapterError(
      endpoint,
      `no conference named "${options.conference}". It lists: ${names}`,
    );
  }

  const rows: NcaaRow[] = [];
  const unmatched: string[] = [];
  let skipped = 0;
  for (const raw of table.standings) {
    const row = NcaaStandingRow.safeParse(raw);
    const [cw, cl, ow, ol] = row.success
      ? [
          count(row.data['Conference W']),
          count(row.data['Conference L']),
          count(row.data['Overall W']),
          count(row.data['Overall L']),
        ]
      : [null, null, null, null];
    if (!row.success || cw === null || cl === null || ow === null || ol === null) {
      skipped++;
      continue;
    }
    const teamId = matchNcaaTeam(row.data.School, options.teams, options.aliases);
    if (!teamId) {
      unmatched.push(row.data.School);
      continue;
    }
    rows.push({
      teamId,
      overall: { wins: ow, losses: ol, ties: null },
      conference: { wins: cw, losses: cl, ties: null },
      streak: row.data['Overall STREAK'] || null,
    });
  }
  return { rows, unmatched, skipped, updated: parsed.data.updated ?? null };
}
