import type { z } from 'zod';
import type { Game, SeasonData, Snapshot, Sport } from '@extra-point/schema';
import {
  lastGame,
  nextGame,
  standingsFor,
  topPlayer,
  lastConferenceWeek,
  leadersFor,
  playerFor,
} from '@extra-point/schema';
import { aroundFromGames } from './around-the-conference/from-schema.ts';
import { AroundData } from './around-the-conference/data.ts';
import { CornerBugData } from './corner-bug/data.ts';
import { FinalScoreData } from './final-score/data.ts';
import { finalScoreFromGame } from './final-score/from-schema.ts';
import { FullScreenTextData } from './full-screen-text/data.ts';
import { textFromInput } from './full-screen-text/from-schema.ts';
import { HeadToHeadData } from './head-to-head/data.ts';
import { headToHeadFromContext } from './head-to-head/from-schema.ts';
import { LowerThirdNameData } from './lower-third-name/data.ts';
import { LowerThirdTopicData } from './lower-third-topic/data.ts';
import { topicFromInput } from './lower-third-topic/from-schema.ts';
import { MatchupData } from './matchup-preview/data.ts';
import { matchupFromContext } from './matchup-preview/from-schema.ts';
import { PlayerCardData } from './player-card/data.ts';
import { playerCardFromContext } from './player-card/from-schema.ts';
import type { AssetUrl } from './shared/data.ts';
import type { CardStatsConfig } from './shared/stats.ts';
import { StandingsData } from './standings/data.ts';
import { standingsFromTable } from './standings/from-schema.ts';
import { LeadersData } from './stat-leaders/data.ts';
import { leadersFromSnapshot } from './stat-leaders/from-schema.ts';
import { ScheduleData } from './upcoming-schedule/data.ts';
import { scheduleFromGames } from './upcoming-schedule/from-schema.ts';

// A smoke render: every template, built from a REAL snapshot the way the control app builds it,
// for each sport that has data. It exists so a template that cannot draw this week's real data
// shows up in CI before anyone opens the app.
//
// Each entry is one of:
//   render  data that passed the template's own schema, ready to draw
//   skip    the snapshot has nothing for this template (no game this week, no box score yet):
//           said out loud with the reason, never silent, and not a failure
//   fail    the template's builder produced data its own schema rejects: a real defect

export type SmokeCase =
  | { kind: 'render'; id: string; template: string; sport: string | null; data: unknown }
  | { kind: 'skip'; id: string; template: string; sport: string | null; reason: string }
  | { kind: 'fail'; id: string; template: string; sport: string | null; reason: string };

export interface SmokeSport {
  sport: Sport;
  label: string;
  /** config/stats/<sport>.json, or null when the sport has none. */
  config: CardStatsConfig | null;
}

export interface SmokeInput {
  season: SeasonData;
  snapshot: Snapshot;
  sports: readonly SmokeSport[];
  timezone: string;
  assetUrl: AssetUrl;
  /** The show logo for the corner bug. */
  showLogo: string;
}

const oneLine = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).split('\n')[0]!.slice(0, 240);

export function buildSmokeCases(input: SmokeInput): SmokeCase[] {
  const { season, snapshot, timezone, assetUrl } = input;
  const ctx = { season, snapshot };
  const homeId = season.meta.homeTeamId;
  const home = season.teams[homeId];
  const out: SmokeCase[] = [];

  /** Builds data, checks it against the template's own schema, and records what happened. */
  const attempt = (
    id: string,
    template: string,
    sport: string | null,
    schema: z.ZodType,
    build: () => unknown,
  ) => {
    let data: unknown;
    try {
      data = build();
    } catch (error) {
      out.push({ kind: 'skip', id, template, sport, reason: oneLine(error) });
      return;
    }
    const checked = schema.safeParse(data);
    out.push(
      checked.success
        ? { kind: 'render', id, template, sport, data: checked.data }
        : { kind: 'fail', id, template, sport, reason: oneLine(checked.error) },
    );
  };
  const skip = (id: string, template: string, sport: string | null, reason: string) =>
    out.push({ kind: 'skip', id, template, sport, reason });
  const need = <T>(value: T | null | undefined, reason: string): T => {
    if (value === null || value === undefined) throw new Error(reason);
    return value;
  };

  // The manual-text templates need no sport.
  attempt('lower-third-name', 'lower-third-name', null, LowerThirdNameData, () => ({
    name: 'Sam Rivera',
    title: 'Play-by-play',
  }));
  attempt('lower-third-topic', 'lower-third-topic', null, LowerThirdTopicData, () =>
    topicFromInput({ topic: 'Hilltoppers open conference play', team: home, assetUrl }),
  );
  attempt('corner-bug', 'corner-bug', null, CornerBugData, () => ({
    logo: input.showLogo,
    label: 'Weekly roundup',
  }));
  attempt('full-screen-text', 'full-screen-text', null, FullScreenTextData, () =>
    textFromInput({
      kind: 'quote',
      text: 'We play for each other, and that is the whole thing.',
      attribution: 'Head coach',
      team: home,
      assetUrl,
    }),
  );

  const games = Object.values(snapshot.games);
  for (const s of input.sports) {
    const ofSport = games.filter((g) => g.sport === s.sport);
    if (ofSport.length === 0) {
      skip(`no-games-${s.sport}`, '(all)', s.sport, `no ${s.label} games in the snapshot`);
      continue;
    }
    const tag = (template: string, extra = '') => `${template}-${s.sport}${extra}`;
    const config = s.config;
    const firstLeader = config?.leaders ? Object.keys(config.leaders)[0] : undefined;

    attempt(tag('final-score'), 'final-score', s.sport, FinalScoreData, () =>
      finalScoreFromGame({
        game: need(lastGame(ctx, homeId, s.sport), 'WKU has no final game'),
        teams: season.teams,
        records: snapshot.records,
        timezone,
        assetUrl,
      }),
    );
    attempt(tag('standings'), 'standings', s.sport, StandingsData, () =>
      standingsFromTable({
        standings: need(standingsFor(ctx, s.sport), 'no standings table'),
        teams: season.teams,
        homeTeamId: homeId,
        sportLabel: s.label,
        assetUrl,
      }),
    );
    attempt(tag('around-the-conference'), 'around-the-conference', s.sport, AroundData, () => {
      const week = lastConferenceWeek(ctx, s.sport);
      if (week.length === 0) throw new Error('no conference games in the last seven days');
      return aroundFromGames({
        games: week,
        teams: season.teams,
        homeTeamId: homeId,
        title: standingsFor(ctx, s.sport)?.conference ?? home?.conference ?? 'Conference',
        sportLabel: s.label,
        timezone,
        assetUrl,
      });
    });
    attempt(tag('upcoming-schedule'), 'upcoming-schedule', s.sport, ScheduleData, () => {
      const upcoming = ofSport.filter(
        (g: Game) =>
          g.status === 'scheduled' && (g.homeTeamId === homeId || g.awayTeamId === homeId),
      );
      if (upcoming.length === 0) throw new Error('WKU has no upcoming games');
      return scheduleFromGames({
        teamId: homeId,
        games: ofSport,
        teams: season.teams,
        records: snapshot.records.filter((r) => r.sport === s.sport),
        sportLabel: s.label,
        timezone,
        assetUrl,
      });
    });
    attempt(tag('matchup-preview'), 'matchup-preview', s.sport, MatchupData, () =>
      matchupFromContext({
        ctx,
        gameId: need(nextGame(ctx, homeId, s.sport), 'WKU has no upcoming game').id,
        config,
        sportLabel: s.label,
        timezone,
        assetUrl,
      }),
    );

    if (!config || !firstLeader) {
      for (const t of ['stat-leaders', 'player-card', 'head-to-head'])
        skip(tag(t), t, s.sport, `${s.label} has no player stats`);
      continue;
    }
    for (const scope of ['team', 'conference'] as const) {
      attempt(tag('stat-leaders', `-${scope}`), 'stat-leaders', s.sport, LeadersData, () =>
        leadersFromSnapshot({
          ctx,
          sport: s.sport,
          category: firstLeader,
          scope,
          config,
          sportLabel: s.label,
          assetUrl,
        }),
      );
    }

    const star = topPlayer(ctx, homeId, s.sport, firstLeader);
    const card = (which: string, id: string) =>
      attempt(tag('player-card', id), 'player-card', s.sport, PlayerCardData, () =>
        playerCardFromContext({
          ctx,
          playerId: need(star, `WKU has no ${firstLeader} leader`),
          which,
          config,
          timezone,
          assetUrl,
        }),
      );
    card('season', '-season');
    card('last', '-last-game');

    // A player from a box score who is not in the season data, on a card: "any player".
    const guest = Object.values(snapshot.guestPlayers).find((p) => p.sport === s.sport);
    attempt(tag('player-card', '-guest'), 'player-card', s.sport, PlayerCardData, () =>
      playerCardFromContext({
        ctx,
        playerId: need(
          guest?.id,
          'no box-score guest players yet (the weekly pull has not read box scores)',
        ),
        which: 'last',
        config,
        timezone,
        assetUrl,
      }),
    );

    // WKU's leader against the next opponent's leader, both for the season. The season stats
    // cover WKU and its conference, so a non-conference opponent may have none: then the
    // strongest other player on the conference leader list stands in.
    attempt(tag('head-to-head'), 'head-to-head', s.sport, HeadToHeadData, () => {
      const next = need(nextGame(ctx, homeId, s.sport), 'WKU has no upcoming game');
      const opponent = next.homeTeamId === homeId ? next.awayTeamId : next.homeTeamId;
      const right =
        topPlayer(ctx, opponent, s.sport, firstLeader) ??
        leadersFor(ctx, s.sport, firstLeader, 'conference')?.rows.find(
          (r) => playerFor(ctx, r.subjectId)?.teamId !== homeId,
        )?.subjectId;
      return headToHeadFromContext({
        ctx,
        left: { playerId: need(star, 'WKU has no leader'), which: 'season' },
        right: { playerId: need(right, 'no other player has a leader line'), which: 'season' },
        config,
        sportLabel: s.label,
        timezone,
        assetUrl,
      });
    });
  }
  return out;
}
