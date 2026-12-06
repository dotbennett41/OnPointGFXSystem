import type { Game, Issue, SeasonData, Sport, Standings, TeamRecord } from '@extra-point/schema';

const DAY_MS = 24 * 60 * 60 * 1000;

// The weekly rules. An error means a graphic built from this data could be wrong on air.
// A warning is worth a look. Notes are plain facts.
export function validateWeekly(input: {
  sport: Sport;
  homeTeamId: string;
  season: SeasonData;
  crosswalk: Readonly<Record<string, string>>;
  games: Readonly<Record<string, Game>>;
  records: readonly TeamRecord[];
  unmapped: readonly { espnId: string; name: string }[];
  collectWarnings: readonly string[];
  now: Date;
}): { issues: Issue[]; notes: string[] } {
  const { sport, homeTeamId } = input;
  const issues: Issue[] = [];
  const notes: string[] = [];
  const add = (severity: Issue['severity'], code: string, message: string, entity: string | null) =>
    issues.push({ severity, code, message, sport, entity });
  const name = (id: string) => input.season.teams[id]?.school ?? id;

  const games = Object.values(input.games);
  const homeGames = games.filter((g) => g.homeTeamId === homeTeamId || g.awayTeamId === homeTeamId);
  if (homeGames.length === 0) {
    add('error', 'no_home_games', `No ${name(homeTeamId)} games were found`, null);
  } else if (!homeGames.some((g) => g.status === 'final' || g.status === 'in_progress')) {
    notes.push(`${name(homeTeamId)} has not played yet this season`);
  }

  for (const game of games) {
    if (game.status === 'final' && game.score === null) {
      add(
        'error',
        'final_no_score',
        `${name(game.awayTeamId)} at ${name(game.homeTeamId)} is final with no score`,
        `games.${game.id}`,
      );
    }
    if (game.status === 'scheduled' && input.now.getTime() - Date.parse(game.date) > DAY_MS) {
      add(
        'warning',
        'stale_scheduled',
        `${name(game.awayTeamId)} at ${name(game.homeTeamId)} is still scheduled more than a day after its start`,
        `games.${game.id}`,
      );
    }
  }

  // The last WKU game and the next one are what most graphics show.
  const finals = homeGames.filter((g) => g.status === 'final');
  const week = (g: Game) => Date.parse(g.date);
  const newestFinal = finals.sort((a, b) => week(b) - week(a))[0];
  if (newestFinal && input.now.getTime() - week(newestFinal) > 14 * DAY_MS) {
    notes.push(`No ${name(homeTeamId)} game in the last two weeks`);
  }

  const haveRecord = new Set(input.records.map((r) => r.teamId));
  for (const id of new Set(Object.values(input.crosswalk))) {
    // Non-conference opponents, often not Division I, have no record on ESPN. That is normal.
    const matters = id === homeTeamId || input.season.teams[id]?.conference !== null;
    if (matters && !haveRecord.has(id)) {
      add(
        id === homeTeamId ? 'error' : 'warning',
        'no_record',
        `${name(id)} has no record`,
        `teams.${id}`,
      );
    }
  }

  const conferenceRecords = input.records.filter((r) => r.conference !== null);
  if (
    conferenceRecords.length > 0 &&
    conferenceRecords.every((r) => r.conference?.wins === 0 && r.conference.losses === 0)
  ) {
    notes.push('No conference games played yet, so standings are ordered by overall record');
  }

  const shown = new Set(games.flatMap((g) => [g.homeTeamId, g.awayTeamId]));
  for (const id of shown) {
    const team = input.season.teams[id];
    if (team && !team.logos.primary) {
      add('warning', 'team_no_logo', `${team.school} has no logo`, `teams.${id}`);
    }
  }

  for (const team of input.unmapped) {
    add(
      'warning',
      'unmapped_team',
      `${team.name} (ESPN ${team.espnId}) is not in the season data, so its games were left out. Run season setup.`,
      null,
    );
  }
  for (const message of input.collectWarnings) add('warning', 'source_warning', message, null);
  return { issues, notes };
}

// "Standings rows add up": the checks a table must pass before a graphic shows it. All are
// warnings, because a lagging source is more likely than a wrong table, and the producer
// decides. Takes the finished table, whichever source built it.
export function validateStandings(input: {
  standings: Standings;
  homeTeamId: string;
  season: SeasonData;
}): Issue[] {
  const { standings, homeTeamId } = input;
  const issues: Issue[] = [];
  const add = (code: string, message: string, entity: string | null) =>
    issues.push({ severity: 'warning', code, message, sport: standings.sport, entity });
  const name = (id: string) => input.season.teams[id]?.school ?? id;
  const games = (r: { wins: number; losses: number; ties: number | null }) =>
    r.wins + r.losses + (r.ties ?? 0);

  if (!standings.rows.some((r) => r.teamId === homeTeamId)) {
    add(
      'standings_no_home',
      `${name(homeTeamId)} is not in the ${standings.conference} table`,
      null,
    );
  }

  // A team cannot have played more conference games than games.
  for (const row of standings.rows) {
    if (row.conference && games(row.conference) > games(row.overall)) {
      add(
        'standings_row_impossible',
        `${name(row.teamId)} shows ${games(row.conference)} conference games but only ${games(row.overall)} games in all`,
        `teams.${row.teamId}`,
      );
    }
  }

  // Every conference game has one winner and one loser, so across the whole table the wins and
  // the losses are equal. It can only be checked when every row has a conference record.
  // (The table is the member list ESPN or NCAA.com gives, which is not the same as every team the
  // season data has ever marked as a member, so the table's own rows are what is compared.)
  const withRecord = standings.rows.filter((r) => r.conference !== null);
  if (withRecord.length > 1 && withRecord.length === standings.rows.length) {
    const wins = withRecord.reduce((n, r) => n + (r.conference?.wins ?? 0), 0);
    const losses = withRecord.reduce((n, r) => n + (r.conference?.losses ?? 0), 0);
    if (wins !== losses) {
      add(
        'standings_unbalanced',
        `The ${standings.conference} table does not add up: ${wins} conference wins but ${losses} losses. A game may be missing from one team's record`,
        null,
      );
    }
  }
  return issues;
}
