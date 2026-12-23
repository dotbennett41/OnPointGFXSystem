import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SeasonData,
  countIssues,
  type Issue,
  type Player,
  type Report,
  type Sport,
  type Team,
} from '@extra-point/schema';
import { parseOrThrow } from '../adapters/espn/collect.ts';
import { applyManualRoster, readManualRoster } from '../adapters/manualcsv/roster.ts';
import {
  espnSeasonYear,
  groupTeamsUrl,
  rosterUrl,
  scheduleUrl,
  standingsUrl,
  teamUrl,
  type EspnSport,
} from '../adapters/espn/endpoints.ts';
import {
  EspnEventList,
  EspnGroupTeams,
  EspnRosterResponse,
  EspnStandingsResponse,
  EspnTeamResponse,
} from '../adapters/espn/types.ts';
import type { Client } from '../adapters/shared/http.ts';
import type { Scope, TeamConfig } from '../shared/config.ts';
import { readJsonFile, writeJsonFile } from '../shared/files.ts';
import { downloadAsset, loadManifest, saveManifest } from './assets.ts';
import { crosswalkReport, crosswalkRows, headshotGaps, writeCrosswalk } from './crosswalk.ts';
import { runCutout, type CutoutFn } from './cutout.ts';
import { runLogoOnColor, setLogosOnColor, type LogoOnColorFn } from './logo-on-color.ts';
import { processHeadshots } from './headshots.ts';
import { duplicatePlayers, mapRoster } from './roster.ts';
import { assignTeamId, buildTeam, pickLogos } from './teams.ts';

const MANUAL_DIR = fileURLToPath(new URL('../../config/manual/', import.meta.url));

export interface SeasonRunOptions {
  client: Client;
  scope: Scope;
  teamConfig: TeamConfig;
  sport: Sport & EspnSport;
  season: string;
  dataDir: string;
  /** Where config/manual/<sport>.csv lives. Tests point this at a fixture folder. */
  manualDir?: string;
  /** Makes a cutout from a photo. Tests replace it so they need no Python. */
  cutout?: CutoutFn;
  /** Picks a logo that shows on the team's color. Tests replace it so they need no Python. */
  logoOnColor?: LogoOnColorFn;
  now: () => Date;
}

export interface SeasonRunResult {
  data: SeasonData;
  report: Report;
  downloaded: number;
  unchanged: number;
}

const emptySeason = (scope: Scope, season: string, now: string): SeasonData => ({
  meta: {
    schemaVersion: 1,
    season,
    version: `${season}-r0`,
    generatedAt: now,
    homeTeamId: scope.homeTeamId,
  },
  teams: {},
  players: {},
});

// Compares two season files while ignoring the fields that change on every run.
const stable = (data: unknown) =>
  JSON.stringify(data, (key, value: unknown) =>
    key === 'prov' || key === 'generatedAt' ? undefined : value,
  );

// Season setup for one sport: the crosswalk, rosters, logos and colors. Run by a student when
// a sport's roster posts. Safe to rerun: ids never change and unchanged files are not refetched.
export async function runSeason(options: SeasonRunOptions): Promise<SeasonRunResult> {
  const { client, scope, teamConfig, sport, season, dataDir } = options;
  const sportScope = scope.sports[sport];
  if (!sportScope) throw new Error(`Sport ${sport} is not in config/scope.json`);
  const fetchedAt = options.now().toISOString();
  const warnings: string[] = [];
  const notes: string[] = [];

  const seasonFile = path.join(dataDir, 'season', `${season}.json`);
  const previous = await readJsonFile(seasonFile);
  const before = previous ? SeasonData.parse(previous) : emptySeason(scope, season, fetchedAt);
  const teams: Record<string, Team> = { ...before.teams };
  let players: Record<string, Player> = { ...before.players };

  // 1. Which teams matter: us, our conference, and everyone on our schedule.
  const wanted = new Map<string, { isHome: boolean; isMember: boolean }>();
  wanted.set(sportScope.homeEspnId, { isHome: true, isMember: true });

  const members = await findMembers(client, sport, sportScope.conferenceGroupId, season, warnings);
  for (const espnId of members) {
    wanted.set(espnId, { isHome: espnId === sportScope.homeEspnId, isMember: true });
  }

  const scheduleEndpoint = scheduleUrl(sport, sportScope.homeEspnId);
  const schedule = parseOrThrow(
    EspnEventList,
    await client.getJson(scheduleEndpoint),
    scheduleEndpoint,
  );
  for (const event of schedule.events) {
    for (const competitor of event.competitions[0]?.competitors ?? []) {
      if (!wanted.has(competitor.team.id))
        wanted.set(competitor.team.id, { isHome: false, isMember: false });
    }
  }

  // 2. Each team's page: name, colors, logos. Assign our id to each.
  const assetRoot = path.join(dataDir, 'assets');
  const manifest = await loadManifest(assetRoot);
  let downloaded = 0;
  let unchanged = 0;
  const added: string[] = [];
  const processed: { id: string; isHome: boolean; isMember: boolean }[] = [];

  for (const [espnId, role] of wanted) {
    const endpoint = teamUrl(sport, espnId);
    let espn;
    try {
      espn = parseOrThrow(EspnTeamResponse, await client.getJson(endpoint), endpoint).team;
    } catch (error) {
      if (role.isHome) throw error;
      warnings.push(`Team ESPN ${espnId} failed: ${(error as Error).message}`);
      continue;
    }

    const { id, isNew } = assignTeamId(espn, sport, teams, teamConfig);
    if (isNew) added.push(`${id} (${espn.displayName})`);

    const logos = pickLogos(espn.logos);
    const logoPaths: { primary: string | null; onDark: string | null } = {
      primary: null,
      onDark: null,
    };
    for (const [key, logo, suffix] of [
      ['primary', logos.primary, ''],
      ['onDark', logos.onDark, '-dark'],
    ] as const) {
      if (!logo) continue;
      const relPath = `logos/${id}${suffix}.png`;
      try {
        const result = await downloadAsset({
          client,
          url: logo.href,
          version: logo.lastUpdated ?? null,
          relPath,
          root: assetRoot,
          manifest,
        });
        if (result === 'downloaded') downloaded++;
        else unchanged++;
        logoPaths[key] = `assets/${relPath}`;
      } catch (error) {
        warnings.push(`Logo for ${id} failed: ${(error as Error).message}`);
      }
    }

    // A team's own page names its conference, which finds members the standings missed.
    const member = role.isMember || espn.groups?.id === sportScope.conferenceGroupId;
    teams[id] = buildTeam({
      espn,
      id,
      sport,
      existing: teams[id],
      conference: member ? sportScope.conference : null,
      config: teamConfig,
      fetchedAt,
      logoPaths,
    });
    processed.push({ id, ...role, isMember: member });
  }
  await saveManifest(assetRoot, manifest);

  // Teams are shared by every sport, but only this sport's teams were fetched above. Color fixes
  // reach all of them, so one run of any sport is enough after config/teams.json changes. An id
  // that no sport has met is most likely a typo.
  for (const [id, fix] of Object.entries(teamConfig.colors)) {
    const team = teams[id];
    if (!team) {
      warnings.push(`config/teams.json has a color override for unknown team "${id}"`);
      continue;
    }
    teams[id] = {
      ...team,
      colors: {
        primary: fix.primary ?? team.colors.primary,
        secondary: fix.secondary ?? team.colors.secondary,
      },
    };
  }

  // With every color final, make sure each school's logo shows on it.
  try {
    await setLogosOnColor(teams, dataDir, options.logoOnColor ?? runLogoOnColor);
  } catch (error) {
    warnings.push(`Logos were not checked against team colors: ${(error as Error).message}`);
  }

  // 3. Rosters for our team and our conference. This sport's old players for those teams are
  //    replaced, so a player who left does not linger.
  //    With `rosterTeams: "schedule"` that includes every team WKU plays, not only the conference.
  const memberIds = new Set(processed.filter((t) => t.isMember).map((t) => t.id));
  const rosterTeams = processed.filter((t) => t.isMember || sportScope.rosterTeams === 'schedule');
  const espnRosters = sportScope.rosters === 'espn';
  const replaced = new Set(rosterTeams.map((t) => t.id));
  players = Object.fromEntries(
    Object.entries(players).filter(
      ([, p]) =>
        // Players added by hand are put back from the CSV below, so one taken out of the file goes.
        !(p.sport === sport && (replaced.has(p.teamId) || p.prov.source === 'manual')),
    ),
  );
  let skippedPlayers = 0;
  const rosterFailures: string[] = [];
  // Teams whose roster ESPN says belongs to another season, with how ESPN names that season.
  const staleRosters: string[] = [];
  let staleLabel = '';
  const rosterYear = espnSeasonYear(sport, season);
  for (const team of espnRosters ? rosterTeams : []) {
    const espnId = teams[team.id]?.sourceIds[sport]?.espn;
    if (!espnId) continue;
    const endpoint = rosterUrl(sport, espnId);
    try {
      const roster = parseOrThrow(EspnRosterResponse, await client.getJson(endpoint), endpoint);
      if (roster.season && roster.season.year !== rosterYear) {
        staleRosters.push(team.id);
        staleLabel = roster.season.displayName ?? String(roster.season.year);
      }
      const mapped = mapRoster({
        athletes: roster.athletes,
        teamId: team.id,
        sport,
        season,
        fetchedAt,
      });
      skippedPlayers += mapped.skipped;
      for (const player of mapped.players) players[player.id] = player;
    } catch (error) {
      rosterFailures.push(team.id);
      warnings.push(`Roster for ${team.id} failed: ${(error as Error).message}`);
    }
  }

  // The CSV kept by hand wins over the feeds for the fields it sets, and supplies a roster for
  // a sport ESPN has none for.
  const manual = await readManualRoster(options.manualDir ?? MANUAL_DIR, sport);
  warnings.push(...manual.warnings);
  let manualHeadshots: Record<string, string> = {};
  if (manual.rows.length > 0) {
    const applied = applyManualRoster({
      rows: manual.rows,
      players,
      teams,
      homeTeamId: scope.homeTeamId,
      sport,
      season,
      fetchedAt,
    });
    players = applied.players;
    manualHeadshots = applied.headshotFiles;
    warnings.push(...applied.warnings);
    notes.push(
      `Manual CSV (config/manual/${sport}.csv): ${applied.added} players added, ${applied.changed} changed, ${applied.removed} removed`,
    );
  }

  // Cutouts for the players the sport's `headshots` setting names.
  if (sportScope.headshots !== 'none') {
    const inScope = new Set(
      sportScope.headshots === 'home'
        ? [scope.homeTeamId]
        : sportScope.headshots === 'schedule'
          ? processed.map((t) => t.id)
          : memberIds,
    );
    const result = await processHeadshots({
      client,
      cutout: options.cutout ?? runCutout,
      players,
      who: Object.values(players).filter((p) => p.sport === sport && inScope.has(p.teamId)),
      manualFiles: manualHeadshots,
      manualDir: options.manualDir ?? MANUAL_DIR,
      dataDir,
    });
    players = result.players;
    warnings.push(...result.warnings);
    notes.push(
      `Headshots: ${result.cutOut} cut out, ${result.unchanged} unchanged, ${result.downloaded} photos downloaded`,
    );
  }

  // 4. Check the result and write the report.
  const issues = validateSeason({
    sport,
    homeTeamId: scope.homeTeamId,
    teams,
    players,
    touched: processed.map((t) => t.id),
    rosterTeams: rosterTeams.map((t) => t.id),
    rostersFromEspn: espnRosters,
    rosterFailures,
    skippedPlayers,
    warnings,
  });
  // ESPN keeps serving last season's roster until it posts the new one. Our own players who left
  // are still on it and new ones are missing, so say so, and say where to correct it.
  if (staleRosters.length > 0) {
    const others = staleRosters.filter((id) => id !== scope.homeTeamId).length;
    const ours = staleRosters.includes(scope.homeTeamId);
    issues.push({
      severity: 'warning',
      code: 'roster_stale',
      message: `${
        ours
          ? `ESPN's ${teams[scope.homeTeamId]?.school ?? scope.homeTeamId} roster`
          : 'ESPN rosters'
      } ${ours && others > 0 ? `and ${others} other teams' ` : ''}belong to ${staleLabel}, not ${season}: players who left are still listed and new ones are missing. Either list the real roster yourself (set "rosters": "manual" for ${sport} in config/scope.json and fill in config/manual/${sport}.csv), or fix them one by one in that CSV, or run Season setup again once ESPN posts the ${season} roster`,
      sport,
      entity: ours ? `teams.${scope.homeTeamId}` : null,
    });
  }
  const homePlayers = Object.values(players).filter(
    (p) => p.sport === sport && p.teamId === scope.homeTeamId && p.prov.source === 'espn',
  );
  const twice = duplicatePlayers(homePlayers);
  if (twice.length > 0) {
    const shown = twice
      .slice(0, 10)
      .map(([a, b]) =>
        a.displayName === b.displayName ? a.displayName : `${a.displayName} / ${b.displayName}`,
      );
    issues.push({
      severity: 'warning',
      code: 'roster_duplicates',
      message: `${teams[scope.homeTeamId]?.school ?? scope.homeTeamId} lists ${twice.length} people twice: ${shown.join(', ')}${twice.length > 10 ? `, and ${twice.length - 10} more` : ''}. Take the extra one off with a remove row in config/manual/${sport}.csv`,
      sport,
      entity: `teams.${scope.homeTeamId}`,
    });
  }

  // The gap list and the crosswalk table, for a person to check.
  const crosswalk = crosswalkRows(teams, teamConfig);
  const walk = crosswalkReport({ sport, rows: crosswalk, config: teamConfig, season });
  issues.push(...walk.issues.map((issue) => ({ ...issue, sport })));
  notes.push(...walk.notes);
  if (sportScope.headshots !== 'none') {
    const gapTeams = sportScope.headshots === 'home' ? new Set([scope.homeTeamId]) : memberIds;
    const gapPlayers = Object.values(players).filter(
      (p) => p.sport === sport && gapTeams.has(p.teamId),
    );
    if (gapPlayers.length > 0) {
      const gaps = headshotGaps({
        sport,
        players: gapPlayers,
        schoolOf: (id) => teams[id]?.school ?? id,
        homeTeamId: scope.homeTeamId,
      });
      notes.push(gaps.note);
      if (gaps.issue) issues.push({ ...gaps.issue, sport });
    }
    // Small schools often have no photos at ESPN. That is counted, not listed: a list of them would
    // bury our own gaps.
    if (sportScope.headshots === 'schedule') {
      const outside = new Set(processed.filter((t) => !t.isMember).map((t) => t.id));
      const theirs = Object.values(players).filter(
        (p) => p.sport === sport && outside.has(p.teamId),
      );
      const have = theirs.filter((p) => p.headshot.cutout).length;
      notes.push(`Headshots of non-conference opponents: ${have} of ${theirs.length} have one`);
    }
  }
  if (added.length > 0) notes.push(`Added ${added.length} teams: ${added.join(', ')}`);
  notes.push(`Logos: ${downloaded} downloaded, ${unchanged} unchanged`);

  const draft: SeasonData = {
    meta: { ...before.meta, generatedAt: fetchedAt, homeTeamId: scope.homeTeamId },
    teams,
    players,
  };
  const revision = Number(/-r(\d+)$/.exec(before.meta.version)?.[1] ?? 0);
  const changed =
    stable({ teams: draft.teams, players: draft.players }) !==
    stable({ teams: before.teams, players: before.players });
  draft.meta.version = `${season}-r${changed ? revision + 1 : revision}`;
  const data = SeasonData.parse(draft);

  const report: Report = {
    kind: 'season',
    generatedAt: fetchedAt,
    week: null,
    season,
    issues,
    notes,
  };
  await writeJsonFile(seasonFile, data);
  await writeCrosswalk(dataDir, season, crosswalk);
  await writeJsonFile(path.join(dataDir, 'season', `${season}-${sport}.report.json`), report);
  return { data, report, downloaded, unchanged };
}

export function validateSeason(input: {
  sport: Sport;
  homeTeamId: string;
  teams: Readonly<Record<string, Team>>;
  players: Readonly<Record<string, Player>>;
  touched: readonly string[];
  rosterTeams: readonly string[];
  /** False for a sport ESPN has no rosters for. A missing roster is then expected, not an error. */
  rostersFromEspn?: boolean;
  rosterFailures: readonly string[];
  skippedPlayers: number;
  warnings: readonly string[];
}): Issue[] {
  const { sport, homeTeamId } = input;
  const issues: Issue[] = [];
  const add = (severity: Issue['severity'], code: string, message: string, entity: string | null) =>
    issues.push({ severity, code, message, sport, entity });

  for (const id of input.touched) {
    const team = input.teams[id];
    if (!team) continue;
    const severity = id === homeTeamId ? 'error' : 'warning';
    if (!team.logos.primary)
      add(severity, 'team_no_logo', `${team.school} has no logo`, `teams.${id}`);
    if (!team.colors.primary)
      add('warning', 'team_no_colors', `${team.school} has no team color`, `teams.${id}`);
  }

  for (const id of input.rosterTeams) {
    const players = Object.values(input.players).filter(
      (p) => p.teamId === id && p.sport === sport,
    );
    if (
      players.length === 0 &&
      !input.rosterFailures.includes(id) &&
      input.rostersFromEspn === false
    ) {
      // Only our own team's roster is worth flagging when it comes from somewhere else.
      if (id === homeTeamId)
        add(
          'warning',
          'roster_manual',
          `No ${input.teams[id]?.school ?? id} roster yet. ESPN has none for this sport, so it comes from WKU Athletics or a CSV file`,
          `teams.${id}`,
        );
    } else if (players.length === 0 && !input.rosterFailures.includes(id)) {
      add(
        id === homeTeamId ? 'error' : 'warning',
        'roster_empty',
        `${input.teams[id]?.school ?? id} has no roster`,
        `teams.${id}`,
      );
    }
  }
  for (const id of input.rosterFailures) {
    add(
      id === homeTeamId ? 'error' : 'warning',
      'roster_failed',
      `Roster for ${id} could not be read`,
      `teams.${id}`,
    );
  }
  if (input.skippedPlayers > 0) {
    add(
      'warning',
      'players_skipped',
      `${input.skippedPlayers} players had unreadable data and were skipped`,
      null,
    );
  }

  // Every player on our own team needs a jersey number for the player card.
  for (const player of Object.values(input.players)) {
    if (player.teamId === homeTeamId && player.sport === sport && player.jersey === null) {
      add(
        'warning',
        'player_no_jersey',
        `${player.displayName} has no jersey number`,
        `players.${player.id}`,
      );
    }
  }
  for (const message of input.warnings) add('warning', 'source_warning', message, null);
  return issues;
}

// The ESPN ids of the conference's teams. Tries the standings first, then the core API's list
// for this season and the one before it (a spring sport's new season is not listed until ESPN
// publishes it, and last year's members are the best guess until then). Failures are warnings:
// a team's own page can still name its conference later.
async function findMembers(
  client: Client,
  sport: Sport & EspnSport,
  groupId: string,
  season: string,
  warnings: string[],
): Promise<string[]> {
  // What went wrong is only reported if no source finds any members.
  const problems: string[] = [];
  const standingsEndpoint = standingsUrl(sport, groupId);
  try {
    const standings = EspnStandingsResponse.safeParse(await client.getJson(standingsEndpoint));
    if (standings.success && standings.data.standings.entries.length > 0) {
      return standings.data.standings.entries.map((e) => e.team.id);
    }
  } catch (error) {
    problems.push(`Conference standings failed: ${(error as Error).message}`);
  }

  const year = espnSeasonYear(sport, season);
  for (const tryYear of [year, year - 1]) {
    const endpoint = groupTeamsUrl(sport, tryYear, groupId);
    try {
      const list = parseOrThrow(EspnGroupTeams, await client.getJson(endpoint), endpoint);
      const ids = list.items
        .map((item) => /\/teams\/(\d+)/.exec(item.$ref)?.[1])
        .filter((id): id is string => id !== undefined);
      if (ids.length > 0) {
        if (tryYear !== year) {
          warnings.push(
            `ESPN has no ${year} conference list yet for ${sport}, so ${tryYear}'s ${ids.length} teams are used`,
          );
        }
        return ids;
      }
    } catch (error) {
      problems.push(`Conference list for ${tryYear} failed: ${(error as Error).message}`);
    }
  }
  warnings.push(...problems);
  warnings.push(
    `No conference members found for ${sport}. Teams on WKU's schedule that name the conference are used`,
  );
  return [];
}

export { countIssues };
