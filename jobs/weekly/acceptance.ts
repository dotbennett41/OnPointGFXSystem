import path from 'node:path';
import { Manifest, SeasonData, Snapshot } from '@extra-point/schema';
import type { Sport } from '@extra-point/schema';
import type { Scope } from '../shared/config.ts';
import { readJsonFile } from '../shared/files.ts';
import { sportsInSeason } from './run.ts';

// Phase 2's "done when", asked of a data folder (the data branch checkout, or a local run):
// one valid snapshot that covers every sport in season, WKU, every conference team and every
// non-conference opponent, with season stats for the sports that have them, and the baseball
// preseason roster in the season data. A fail is something Phase 2 promised and the data lacks.
// A note is a known gap, listed so nobody is surprised by it.
export type CheckLevel = 'pass' | 'fail' | 'note';
export interface DataCheck {
  level: CheckLevel;
  sport: Sport | null;
  text: string;
}

export async function checkData(dataDir: string, scope: Scope): Promise<DataCheck[]> {
  const out: DataCheck[] = [];
  const add = (level: CheckLevel, sport: Sport | null, text: string) =>
    out.push({ level, sport, text });
  const ok = (sport: Sport | null, text: string) => add('pass', sport, text);
  const fail = (sport: Sport | null, text: string) => add('fail', sport, text);

  const manifestRaw = await readJsonFile(path.join(dataDir, 'latest.json'));
  const manifest = Manifest.safeParse(manifestRaw);
  if (!manifest.success) {
    fail(null, 'latest.json is missing or not valid: there is no published week');
    return out;
  }
  const snapshotRaw = await readJsonFile(path.join(dataDir, manifest.data.snapshot));
  const snapshot = Snapshot.safeParse(snapshotRaw);
  if (!snapshot.success) {
    fail(null, `${manifest.data.snapshot} is missing or does not match the schema`);
    return out;
  }
  const seasonRaw = await readJsonFile(path.join(dataDir, manifest.data.seasonData));
  const seasonParsed = SeasonData.safeParse(seasonRaw);
  if (!seasonParsed.success) {
    fail(null, `${manifest.data.seasonData} is missing or does not match the schema`);
    return out;
  }
  const snap = snapshot.data;
  const season = seasonParsed.data;
  ok(null, `Week ${snap.meta.week}: the snapshot and the season data are valid`);

  if (snap.meta.seasonDataVersion === season.meta.version) {
    ok(null, `The snapshot was built on the current season data (${season.meta.version})`);
  } else {
    add(
      'note',
      null,
      `The snapshot was built on season data ${snap.meta.seasonDataVersion}, but the file is ${season.meta.version}: season setup ran since. Run the Weekly pull again`,
    );
  }
  if (snap.meta.errors === 0) ok(null, 'The snapshot has no errors');
  else fail(null, `The snapshot has ${snap.meta.errors} errors. Read its report`);

  const home = scope.homeTeamId;
  const gaps: string[] = [];

  for (const sport of sportsInSeason(scope)) {
    const sportScope = scope.sports[sport];
    if (!sportScope) continue;
    const games = Object.values(snap.games).filter((g) => g.sport === sport);
    const homeGames = games.filter((g) => g.homeTeamId === home || g.awayTeamId === home);
    if (homeGames.length > 0) ok(sport, `${homeGames.length} WKU games`);
    else {
      fail(sport, 'No WKU games');
      continue;
    }

    const records = snap.records.filter((r) => r.sport === sport);
    const recorded = new Set(records.map((r) => r.teamId));
    const conferenceTeams = Object.values(season.teams).filter(
      (t) => t.conference === sportScope.conference && t.sourceIds[sport] !== undefined,
    );
    const missingConference = conferenceTeams.filter((t) => !recorded.has(t.id));
    if (conferenceTeams.length > 0 && missingConference.length === 0) {
      ok(sport, `All ${conferenceTeams.length} ${sportScope.conference} teams have a record`);
    } else {
      fail(
        sport,
        conferenceTeams.length === 0
          ? `No ${sportScope.conference} teams in the season data`
          : `${missingConference.length} of ${conferenceTeams.length} conference teams have no record: ${missingConference.map((t) => t.school).join(', ')}`,
      );
    }

    // Opponents: each must be a team the season data knows, so a graphic can name and draw it.
    // Many non-conference opponents are not Division I and have no record on ESPN; that is normal.
    const opponents = new Set(
      homeGames.map((g) => (g.homeTeamId === home ? g.awayTeamId : g.homeTeamId)),
    );
    const unknown = [...opponents].filter((id) => !season.teams[id]);
    if (unknown.length === 0)
      ok(sport, `All ${opponents.size} WKU opponents are in the season data`);
    else
      fail(sport, `${unknown.length} opponents are not in the season data: ${unknown.join(', ')}`);
    const noLogo = [...opponents].filter(
      (id) => season.teams[id] && !season.teams[id]?.logos.primary,
    );
    if (noLogo.length > 0) {
      add('note', sport, `${noLogo.length} opponents have no logo (a name card is used for them)`);
    }

    if (snap.standings.some((s) => s.sport === sport && s.rows.length > 0)) {
      ok(sport, 'Standings are present');
    } else {
      gaps.push(sport);
      add('note', sport, 'No standings (no source reachable for this sport yet)');
    }

    if (sportScope.statCategories.length > 0) {
      const lines = snap.stats.filter((s) => s.sport === sport && s.scope === 'season');
      const homePlayers = Object.values(season.players).filter(
        (p) => p.sport === sport && p.teamId === home,
      );
      const withLine = new Set(lines.map((l) => l.subject.id));
      const covered = homePlayers.filter((p) => withLine.has(p.id)).length;
      if (lines.length > 0 && covered > 0) {
        ok(
          sport,
          `Season stats: ${lines.length} player lines, ${covered} of ${homePlayers.length} WKU players (the rest have not played)`,
        );
      } else {
        fail(sport, 'No season stats, but this sport is set up for them');
      }
      const leaders = snap.leaders.filter((l) => l.sport === sport);
      const missing = sportScope.statCategories.filter(
        (c) => !leaders.some((l) => l.category === c && l.scope === 'team' && l.rows.length > 0),
      );
      if (missing.length === 0)
        ok(sport, `All ${sportScope.statCategories.length} leader lists are built`);
      else if (missing.length === sportScope.statCategories.length) {
        fail(sport, 'No leader lists');
      } else {
        add('note', sport, `Leader lists with nobody on them: ${missing.join(', ')}`);
      }
    } else {
      add('note', sport, 'No season stats or leaders (no source reachable for this sport yet)');
    }

    if (sportScope.gameStatsGames > 0) {
      const lines = snap.stats.filter((l) => l.sport === sport && l.scope === 'game');
      const known = (id: string) =>
        season.players[id] !== undefined || snap.guestPlayers[id] !== undefined;
      const orphan = lines.filter((l) => !snap.games[l.gameId ?? ''] || !known(l.subject.id));
      const finals = homeGames
        .filter((g) => g.status === 'final')
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, sportScope.gameStatsGames);
      const without = finals.filter((g) => !lines.some((l) => l.gameId === g.id));
      if (lines.length === 0) fail(sport, 'No game stats, but this sport is set up for them');
      else if (orphan.length > 0) {
        fail(
          sport,
          `${orphan.length} game stat lines point at a game or player the snapshot does not have`,
        );
      } else if (without.length > 0) {
        fail(sport, `${without.length} of WKU's last ${finals.length} games have no box score`);
      } else {
        ok(
          sport,
          `Game stats: ${lines.length} player lines for ${new Set(lines.map((l) => l.gameId)).size} games, WKU's last ${finals.length} included`,
        );
      }
    }

    const roster = Object.values(season.players).filter(
      (p) => p.sport === sport && p.teamId === home,
    );
    if (roster.length === 0) {
      add('note', sport, 'WKU roster is empty: it waits for config/manual/' + `${sport}.csv`);
    } else {
      ok(sport, `WKU roster loaded: ${roster.length} players`);
    }
  }

  // The baseball preseason roster, loaded by season setup whether or not baseball is in season.
  if (scope.sports.baseball) {
    const baseball = Object.values(season.players).filter(
      (p) => p.sport === 'baseball' && p.teamId === home,
    );
    if (baseball.length > 0) ok('baseball', `Preseason roster loaded: ${baseball.length} players`);
    else fail('baseball', 'The baseball preseason roster is not in the season data');
  }
  return out;
}

export const failures = (checks: readonly DataCheck[]): DataCheck[] =>
  checks.filter((c) => c.level === 'fail');

export function formatChecks(checks: readonly DataCheck[]): string {
  const mark = { pass: 'PASS', fail: 'FAIL', note: 'NOTE' } as const;
  const lines = checks.map((c) => `${mark[c.level]}  ${c.sport ?? 'all'}: ${c.text}`);
  const bad = failures(checks).length;
  lines.push('', bad === 0 ? 'Phase 2 data check: PASSED' : `Phase 2 data check: ${bad} FAILED`);
  return `${lines.join('\n')}\n`;
}
