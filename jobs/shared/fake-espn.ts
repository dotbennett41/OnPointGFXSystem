import { readFileSync } from 'node:fs';
import type { Client } from '../adapters/shared/http.ts';
import {
  LEAGUE_PATH,
  type EspnSport,
  rosterUrl,
  scheduleUrl,
  scoreboardUrl,
  standingsUrl,
  teamUrl,
} from '../adapters/espn/endpoints.ts';
import type { Scope, TeamConfig } from './config.ts';

// Test support: a fake ESPN that answers from the recorded files in fixtures/espn.
export const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../fixtures/espn/${name}`, import.meta.url), 'utf8'));

export const scope: Scope = {
  homeTeamId: 'wku',
  season: '2026-27',
  timezone: 'America/Chicago',
  scoreboardDaysBack: 7,
  sports: {
    mbb: {
      label: "Men's basketball",
      inSeason: true,
      homeEspnId: '98',
      conference: 'Conference USA',
      conferenceGroupId: '11',
      hasTies: false,
      pastGames: 8,
      upcomingGames: 8,
      statCategories: [],
    },
    wbb: {
      label: "Women's basketball",
      inSeason: true,
      homeEspnId: '98',
      conference: 'Conference USA',
      conferenceGroupId: '11',
      hasTies: false,
      pastGames: 8,
      upcomingGames: 8,
      statCategories: [],
    },
  },
};
export const config: TeamConfig = {
  pins: { 'mbb:98': 'wku', 'wbb:98': 'wku' },
  names: {},
  colors: {},
};
export const NOW = () => new Date('2026-12-05T15:00:00.000Z');

// A page for a team we did not record: the WKU page with the names and ids changed.
function syntheticTeam(sport: EspnSport, id: string): unknown {
  const page = structuredClone(fixture(`${sport}-team-98.json`)) as {
    team: Record<string, unknown> & { logos: { href: string }[] };
  };
  page.team['id'] = id;
  page.team['displayName'] = `School ${id} Mascot${id}`;
  page.team['location'] = `School ${id}`;
  page.team['name'] = `Mascot${id}`;
  page.team['abbreviation'] = `S${id}`;
  for (const logo of page.team.logos) logo.href = logo.href.replace('/98.png', `/${id}.png`);
  return page;
}

// What was recorded for each sport (see jobs/adapters/espn/record.ts).
const RECORDED: Partial<Record<EspnSport, { teams: string[]; day: string }>> = {
  mbb: { teams: ['98', '242', '2534'], day: '20261204' },
  wbb: { teams: ['98', '2097', '55'], day: '20261202' },
};

export interface FakeOptions {
  failRosterFor?: string;
  failScheduleFor?: string;
  /** Replaces the WKU roster, for every sport. */
  roster?: unknown;
  /** Sports whose every request fails, to test a partial outage. */
  failSport?: EspnSport;
}

const sportOf = (url: string): EspnSport => {
  const found = (Object.entries(LEAGUE_PATH) as [EspnSport, string][]).find(([, path]) =>
    url.includes(`/${path}/`),
  );
  if (!found) throw new Error(`unexpected url ${url}`);
  return found[0];
};

// Serves recorded ESPN responses by URL. Counts byte downloads so reruns can be checked.
export function fakeClient(options: FakeOptions = {}): Client & { byteRequests: string[] } {
  const byteRequests: string[] = [];
  return {
    byteRequests,
    getBytes(url) {
      byteRequests.push(url);
      return Promise.resolve(new TextEncoder().encode(`image:${url}`));
    },
    getJson(url) {
      const sport = sportOf(url);
      const recorded = RECORDED[sport];
      if (!recorded) return Promise.reject(new Error(`no recording for ${sport}`));
      if (options.failSport === sport) return Promise.reject(new Error(`503 for ${sport}`));
      if (url === standingsUrl(sport, '11'))
        return Promise.resolve(fixture(`${sport}-standings-g11.json`));
      if (url === scheduleUrl(sport, options.failScheduleFor ?? '-')) {
        return Promise.reject(new Error('503 for schedule'));
      }
      if (url === scheduleUrl(sport, '98'))
        return Promise.resolve(fixture(`${sport}-schedule-98.json`));
      if (url.includes('/scoreboard')) {
        return Promise.resolve(
          url === scoreboardUrl(sport, recorded.day, '11')
            ? fixture(`${sport}-scoreboard-${recorded.day}-g11.json`)
            : { events: [] },
        );
      }
      if (url === rosterUrl(sport, '98') && options.roster) return Promise.resolve(options.roster);
      if (url === rosterUrl(sport, options.failRosterFor ?? '-')) {
        return Promise.reject(new Error('503 for roster'));
      }
      if (url.includes('/roster'))
        return Promise.resolve(options.roster ?? fixture(`${sport}-roster-98.json`));
      for (const known of recorded.teams) {
        if (url === teamUrl(sport, known))
          return Promise.resolve(fixture(`${sport}-team-${known}.json`));
      }
      const id = /teams\/(\d+)/.exec(url)?.[1];
      if (id) return Promise.resolve(syntheticTeam(sport, id));
      return Promise.reject(new Error(`unexpected url ${url}`));
    },
  };
}
