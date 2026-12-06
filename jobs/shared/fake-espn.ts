import { readFileSync, readdirSync } from 'node:fs';
import { HttpError, type Client } from '../adapters/shared/http.ts';
import { PUBLIC_NCAA_API } from '../adapters/ncaa/endpoints.ts';
import {
  LEAGUE_PATH,
  groupTeamsUrl,
  type EspnSport,
  rosterUrl,
  scheduleUrl,
  scoreboardUrl,
  standingsUrl,
  teamUrl,
} from '../adapters/espn/endpoints.ts';
import { RECORDING_PLANS } from '../adapters/espn/recording-plans.ts';
import type { Sport } from '@extra-point/schema';
import type { Scope, TeamConfig } from './config.ts';

// Test support: a fake ESPN that answers from the recorded files in fixtures/espn.
export const fixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../fixtures/espn/${name}`, import.meta.url), 'utf8'));

// Scope for tests: all seven sports, with the home team ids and conference groups ESPN uses
// (see config/scope.json). Only the two winter sports are marked in season, as in December.
const entry = (
  label: string,
  homeEspnId: string,
  conferenceGroupId: string,
  extra: Partial<Scope['sports'][Sport]> = {},
): NonNullable<Scope['sports'][Sport]> => ({
  label,
  inSeason: false,
  rosters: 'espn',
  homeEspnId,
  conference: 'Conference USA',
  conferenceGroupId,
  hasTies: false,
  pastGames: 8,
  upcomingGames: 8,
  statCategories: [],
  standingsBy: 'conference',
  // Off here: the picture step needs Python, and only the headshot tests want it.
  headshots: 'none',
  ...extra,
});

export const ncaaFixture = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../fixtures/ncaa/${name}`, import.meta.url), 'utf8'));

const LEADERS = ['ppg', 'rpg', 'apg', 'spg', 'bpg', 'fgPct', 'tpPct', 'ftPct'];
const FOOTBALL_LEADERS = ['passYds', 'rushYds', 'recYds', 'tackles', 'sacks', 'ints', 'points'];

export const scope: Scope = {
  homeTeamId: 'wku',
  season: '2026-27',
  timezone: 'America/Chicago',
  scoreboardDaysBack: 7,
  sports: {
    mbb: entry("Men's basketball", '98', '11', {
      inSeason: true,
      statCategories: LEADERS,
      ncaa: { path: 'basketball-men/d1', conference: 'CUSA' },
    }),
    wbb: entry("Women's basketball", '98', '11', {
      inSeason: true,
      statCategories: LEADERS,
      ncaa: { path: 'basketball-women/d1', conference: 'CUSA' },
    }),
    football: entry('Football', '98', '12', {
      statCategories: FOOTBALL_LEADERS,
      ncaa: { path: 'football/fbs', conference: 'CUSA' },
    }),
    baseball: entry('Baseball', '84', '50'),
    softball: entry('Softball', '496', '60'),
    volleyball: entry('Volleyball', '98', '57', { rosters: 'manual', standingsBy: 'overall' }),
    wsoccer: entry("Women's soccer", '20324', '27', { rosters: 'manual', hasTies: true }),
  },
};
export const config: TeamConfig = {
  pins: {
    'mbb:98': 'wku',
    'wbb:98': 'wku',
    'football:98': 'wku',
    'baseball:84': 'wku',
    'softball:496': 'wku',
    'volleyball:98': 'wku',
    'wsoccer:20324': 'wku',
  },
  names: {},
  colors: {},
  ncaaNames: {},
  confirmed: [],
};
export const NOW = () => new Date('2026-12-05T15:00:00.000Z');
/** A time inside the recorded scoreboard day's pull window for a sport. */
export const nowFor = (sport: EspnSport) => () =>
  new Date(RECORDING_PLANS[sport]?.now ?? '2026-12-05T15:00:00.000Z');

// A page for a team we did not record: the WKU page with the names and ids changed.
function syntheticTeam(sport: EspnSport, id: string, home: string): unknown {
  const page = structuredClone(fixture(`${sport}-team-${home}.json`)) as {
    team: Record<string, unknown> & { logos: { href: string }[] };
  };
  page.team['id'] = id;
  page.team['displayName'] = `School ${id} Mascot${id}`;
  page.team['location'] = `School ${id}`;
  page.team['name'] = `Mascot${id}`;
  page.team['abbreviation'] = `S${id}`;
  for (const logo of page.team.logos) logo.href = logo.href.replace(`/${home}.png`, `/${id}.png`);
  return page;
}

// Which team pages are recorded for a sport: the files named {sport}-team-{id}.json.
function recordedTeams(sport: EspnSport): string[] {
  const dir = new URL('../../fixtures/espn/', import.meta.url);
  return readdirSync(dir)
    .map((name) => new RegExp(`^${sport}-team-(\\d+)\\.json$`).exec(name)?.[1])
    .filter((id): id is string => id !== undefined);
}

export interface FakeOptions {
  failRosterFor?: string;
  failScheduleFor?: string;
  /** Replaces the WKU roster, for every sport. */
  roster?: unknown;
  /** Sports whose every request fails, to test a partial outage. */
  failSport?: EspnSport;
  /** Makes every ncaa-api request fail, as if the service were down. */
  failNcaa?: boolean;
  /** Replaces what ncaa-api answers for a standings path such as "basketball-men/d1". */
  ncaa?: Record<string, unknown>;
  /** ESPN athlete ids that have not played: their season stats answer 404. */
  noStatsFor?: string[];
  /** ESPN athlete ids whose season stats request fails. */
  failStatsFor?: string[];
}

// A season-stats page for a player we did not record: a recorded one with some numbers changed,
// so leader lists have something to sort.
function syntheticAthleteStats(sport: EspnSport, athleteId: string): unknown {
  const first = RECORDING_PLANS[sport]?.statAthletes?.[0];
  const page = structuredClone(fixture(`${sport}-athlete-stats-${first}.json`)) as {
    splits: { categories: { name: string; stats: { name: string; value: number }[] }[] };
  };
  const n = Number(athleteId.slice(-4)) || 1;
  const set = (category: string, name: string, value: number) => {
    const stat = page.splits.categories
      .find((c) => c.name === category)
      ?.stats.find((x) => x.name === name);
    if (stat) stat.value = value;
  };
  if (sport === 'football') {
    set('general', 'gamesPlayed', 5 + (n % 8));
    set('passing', 'passingYards', (n % 7) * 310);
    set('rushing', 'rushingYards', (n % 13) * 85);
    set('receiving', 'receivingYards', (n % 17) * 60);
    set('defensive', 'totalTackles', n % 31);
    set('defensive', 'sacks', (n % 9) / 2);
    set('defensiveInterceptions', 'interceptions', n % 4);
    set('scoring', 'totalPoints', (n % 12) * 6);
  } else {
    set('offensive', 'avgPoints', (n % 23) + 0.5);
    set('general', 'avgRebounds', (n % 11) + 0.2);
    set('general', 'gamesPlayed', 5 + (n % 5));
  }
  return page;
}

const sportOf = (url: string): EspnSport => {
  const found = (Object.entries(LEAGUE_PATH) as [EspnSport, string][]).find(([, path]) =>
    url.includes(`/${path}/`),
  );
  if (found) return found[0];
  // The core API's league paths are not the site API's.
  const core = (Object.keys(LEAGUE_PATH) as EspnSport[]).find((sport) => {
    const probe = groupTeamsUrl(sport, 2000, '0');
    return url.startsWith(probe.slice(0, probe.indexOf('/seasons/')));
  });
  if (core) return core;
  throw new Error(`unexpected url ${url}`);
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
      if (url.startsWith(PUBLIC_NCAA_API)) {
        if (options.failNcaa) return Promise.reject(new Error('503 for ncaa-api'));
        const path = url.slice(`${PUBLIC_NCAA_API}/standings/`.length);
        if (options.ncaa?.[path]) return Promise.resolve(options.ncaa[path]);
        const file = `standings-${path.replace('/', '-')}.json`;
        try {
          return Promise.resolve(ncaaFixture(file));
        } catch {
          return Promise.reject(new HttpError(500, url));
        }
      }
      const sport = sportOf(url);
      const plan = RECORDING_PLANS[sport];
      if (!plan) return Promise.reject(new Error(`no recording for ${sport}`));
      if (options.failSport === sport) return Promise.reject(new Error(`503 for ${sport}`));
      const { home, groupId } = plan;

      const statsFor = /athletes\/(\d+)\/statistics/.exec(url)?.[1];
      if (statsFor) {
        if (options.failStatsFor?.includes(statsFor))
          return Promise.reject(new Error('503 for stats'));
        if (options.noStatsFor?.includes(statsFor)) return Promise.reject(new HttpError(404, url));
        return Promise.resolve(
          plan.statAthletes?.includes(statsFor)
            ? fixture(`${sport}-athlete-stats-${statsFor}.json`)
            : syntheticAthleteStats(sport, statsFor),
        );
      }
      if (url.includes('sports.core.api.espn.com')) {
        const year = Number(/seasons\/(\d+)\//.exec(url)?.[1]);
        return plan.memberYears.includes(year)
          ? Promise.resolve(fixture(`${sport}-members-g${groupId}-${year}.json`))
          : Promise.reject(new Error(`HTTP 404 from ${url}`));
      }
      if (url === standingsUrl(sport, groupId)) {
        return plan.standings
          ? Promise.resolve(fixture(`${sport}-standings-g${groupId}.json`))
          : Promise.reject(new Error(`HTTP 400 from ${url}`));
      }
      if (url === scheduleUrl(sport, options.failScheduleFor ?? '-')) {
        return Promise.reject(new Error('503 for schedule'));
      }
      if (url === scheduleUrl(sport, home))
        return Promise.resolve(fixture(`${sport}-schedule-${home}.json`));
      if (url.includes('/scoreboard')) {
        return Promise.resolve(
          url === scoreboardUrl(sport, plan.day, groupId)
            ? fixture(`${sport}-scoreboard-${plan.day}-g${groupId}.json`)
            : { events: [] },
        );
      }
      if (url === rosterUrl(sport, home) && options.roster) return Promise.resolve(options.roster);
      if (url === rosterUrl(sport, options.failRosterFor ?? '-')) {
        return Promise.reject(new Error('503 for roster'));
      }
      if (url.includes('/roster'))
        return Promise.resolve(options.roster ?? fixture(`${sport}-roster-${home}.json`));
      for (const known of recordedTeams(sport)) {
        if (url === teamUrl(sport, known))
          return Promise.resolve(fixture(`${sport}-team-${known}.json`));
      }
      const id = /teams\/(\d+)/.exec(url)?.[1];
      if (id) return Promise.resolve(syntheticTeam(sport, id, home));
      return Promise.reject(new Error(`unexpected url ${url}`));
    },
  };
}
