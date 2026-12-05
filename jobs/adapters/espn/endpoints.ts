// ESPN's undocumented site API. One place for every URL so a change is a one-line fix.
const BASE = 'https://site.api.espn.com/apis/site/v2/sports';

// League paths per sport. Team ids differ per sport, so a crosswalk entry is keyed by sport too.
export const LEAGUE_PATH = {
  mbb: 'basketball/mens-college-basketball',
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
