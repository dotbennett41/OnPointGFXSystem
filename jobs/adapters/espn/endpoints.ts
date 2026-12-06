// ESPN's undocumented site API. One place for every URL so a change is a one-line fix.
const BASE = 'https://site.api.espn.com/apis/site/v2/sports';

// League paths per sport. Team ids differ per sport, so a crosswalk entry is keyed by sport too.
// Paths come from spike 2 (docs/spikes/spike-1-2-sources.md). A sport is only pulled once it is
// in config/scope.json, so listing a path here costs nothing.
export const LEAGUE_PATH = {
  mbb: 'basketball/mens-college-basketball',
  wbb: 'basketball/womens-college-basketball',
  football: 'football/college-football',
  baseball: 'baseball/college-baseball',
  softball: 'baseball/college-softball',
  volleyball: 'volleyball/womens-college-volleyball',
  wsoccer: 'soccer/usa.ncaa.w.1',
} as const;

export type EspnSport = keyof typeof LEAGUE_PATH;

export function teamUrl(sport: EspnSport, espnTeamId: string): string {
  return `${BASE}/${LEAGUE_PATH[sport]}/teams/${espnTeamId}`;
}

export function scheduleUrl(sport: EspnSport, espnTeamId: string): string {
  return `${teamUrl(sport, espnTeamId)}/schedule`;
}

// ESPN answers 400 to a date range combined with a group, so this takes one day (YYYYMMDD).
export function scoreboardUrl(sport: EspnSport, yyyymmdd: string, groupId: string): string {
  return `${BASE}/${LEAGUE_PATH[sport]}/scoreboard?dates=${yyyymmdd}&groups=${groupId}`;
}

export function rosterUrl(sport: EspnSport, espnTeamId: string): string {
  return `${teamUrl(sport, espnTeamId)}/roster`;
}

// Conference membership and standings. This one lives under /apis/v2, not /apis/site/v2.
export function standingsUrl(sport: EspnSport, groupId: string): string {
  return `https://site.api.espn.com/apis/v2/sports/${LEAGUE_PATH[sport]}/standings?group=${groupId}`;
}

// ESPN's core API lists a conference's teams by season. Used for membership when the standings
// have no table yet (baseball and softball before their season starts). The path differs from
// the site API's: league and sport swap places.
const CORE = 'https://sports.core.api.espn.com/v2/sports';
const CORE_LEAGUE: Record<EspnSport, string> = {
  mbb: 'basketball/leagues/mens-college-basketball',
  wbb: 'basketball/leagues/womens-college-basketball',
  football: 'football/leagues/college-football',
  baseball: 'baseball/leagues/college-baseball',
  softball: 'baseball/leagues/college-softball',
  volleyball: 'volleyball/leagues/womens-college-volleyball',
  wsoccer: 'soccer/leagues/usa.ncaa.w.1',
};

export function groupTeamsUrl(sport: EspnSport, year: number, groupId: string): string {
  return `${CORE}/${CORE_LEAGUE[sport]}/seasons/${year}/types/2/groups/${groupId}/teams?limit=50&lang=en&region=us`;
}

// The year ESPN files a season under. A winter sport's season 2026-27 is ESPN's 2027, a fall
// sport's is 2026, and a spring sport's is 2027.
const FILED_UNDER_END_YEAR: Record<EspnSport, boolean> = {
  mbb: true,
  wbb: true,
  football: false,
  baseball: true,
  softball: true,
  volleyball: false,
  wsoccer: false,
};

export function espnSeasonYear(sport: EspnSport, season: string): number {
  const start = Number.parseInt(season.slice(0, 4), 10);
  if (Number.isNaN(start)) throw new Error(`Season "${season}" should look like 2026-27`);
  return FILED_UNDER_END_YEAR[sport] ? start + 1 : start;
}

// One player's season totals and averages, by ESPN athlete id. Answers 404 for a player who has
// not played. The year is the one ESPN files the season under (see espnSeasonYear).
export function athleteStatsUrl(sport: EspnSport, year: number, athleteId: string): string {
  return `${CORE}/${CORE_LEAGUE[sport]}/seasons/${year}/types/2/athletes/${athleteId}/statistics/0?lang=en&region=us`;
}

// One game's box score: every player on both teams, with that game's stat lines. Answers with
// empty groups for a game that has not been played.
export function boxScoreUrl(sport: EspnSport, eventId: string): string {
  return `${BASE}/${LEAGUE_PATH[sport]}/summary?event=${eventId}`;
}
