import { readFileSync } from 'node:fs';
import type { Client } from '../adapters/shared/http.ts';
import {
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
  timezone: 'America/New_York',
  scoreboardDaysBack: 7,
  sports: {
    mbb: {
      label: "Men's basketball",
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
export const config: TeamConfig = { pins: { 'mbb:98': 'wku' }, names: {}, colors: {} };
export const NOW = () => new Date('2026-12-05T15:00:00.000Z');

// A page for a team we did not record: the WKU page with the names and ids changed.
function syntheticTeam(id: string): unknown {
  const page = structuredClone(fixture('mbb-team-98.json')) as {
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

export interface FakeOptions {
  failRosterFor?: string;
  failScheduleFor?: string;
  roster?: unknown;
}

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
      if (url === standingsUrl('mbb', '11'))
        return Promise.resolve(fixture('mbb-standings-g11.json'));
      if (url === scheduleUrl('mbb', options.failScheduleFor ?? '-')) {
        return Promise.reject(new Error('503 for schedule'));
      }
      if (url === scheduleUrl('mbb', '98')) return Promise.resolve(fixture('mbb-schedule-98.json'));
      if (url.includes('/scoreboard')) {
        return Promise.resolve(
          url === scoreboardUrl('mbb', '20261204', '11')
            ? fixture('mbb-scoreboard-20261204-g11.json')
            : { events: [] },
        );
      }
      if (url === rosterUrl('mbb', '98') && options.roster) return Promise.resolve(options.roster);
      if (url === rosterUrl('mbb', options.failRosterFor ?? '-')) {
        return Promise.reject(new Error('503 for roster'));
      }
      if (url.includes('/roster'))
        return Promise.resolve(options.roster ?? fixture('mbb-roster-98.json'));
      for (const known of ['98', '242', '2534']) {
        if (url === teamUrl('mbb', known))
          return Promise.resolve(fixture(`mbb-team-${known}.json`));
      }
      const id = /teams\/(\d+)/.exec(url)?.[1];
      if (id) return Promise.resolve(syntheticTeam(id));
      return Promise.reject(new Error(`unexpected url ${url}`));
    },
  };
}
