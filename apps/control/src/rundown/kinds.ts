import type { z } from 'zod';
import { z as zod } from 'zod';
import {
  lastConferenceWeek,
  lastGame,
  nextGame,
  playerFor,
  standingsFor,
  topPlayer,
  type Game,
  type Sport,
} from '@extra-point/schema';
import {
  AroundData,
  CornerBugData,
  FinalScoreData,
  FullScreenTextData,
  HeadToHeadData,
  LeadersData,
  LowerThirdNameData,
  LowerThirdTopicData,
  MatchupData,
  PlayerCardData,
  ScheduleData,
  StandingsData,
  aroundFromGames,
  finalScoreFromGame,
  headToHeadFromContext,
  leadersFromSnapshot,
  matchupFromContext,
  nameFromInput,
  playerCardFromContext,
  scheduleFromGames,
  standingsFromTable,
  textFromInput,
  topicFromInput,
} from '@extra-point/templates/src/data.ts';
import { homeTeamId, type RundownEnv } from './env.ts';
import { GameRef, PlayerRef, StatSource, type RundownItem } from './item.ts';

// One entry per template: how its item is described, what its choices default to, and how it is
// turned into the template's data. A builder throws an Error with a plain sentence when it cannot,
// and the sentence is shown to the producer as the reason the item is blocked.

export interface Kind {
  template: string;
  /** Name in the picker. */
  label: string;
  /** Words that find it in the picker's search. */
  keywords: string[];
  needsSport: boolean;
  /** Checks the item's `params`. */
  params: z.ZodType<Record<string, unknown>>;
  /** Checks what the builder returns. The output page checks it again. */
  dataSchema: z.ZodType;
  defaults(env: RundownEnv, sport: Sport | null): Record<string, unknown>;
  /** The item's data. Throws when there is nothing to draw. */
  build(item: RundownItem, params: Record<string, unknown>, env: RundownEnv): unknown;
  /** One line for the rundown list, for example "Final: WKU 78, Liberty 71". */
  title(item: RundownItem, params: Record<string, unknown>, env: RundownEnv): string;
}

const sportInfo = (env: RundownEnv, item: RundownItem) => {
  const info = item.sport ? env.sports[item.sport] : undefined;
  if (!item.sport || !info) throw new Error('Pick a sport for this item.');
  return { sport: item.sport, ...info };
};

const typed = (item: RundownItem, key: string): string => (item.text[key] ?? '').trim();
const headlineOf = (item: RundownItem) => typed(item, 'headline') || null;
const home = (env: RundownEnv) => env.season.teams[homeTeamId(env)];
const school = (env: RundownEnv, teamId: string) => env.season.teams[teamId]?.school ?? teamId;

export function gameFor(ref: GameRef, env: RundownEnv): Game {
  if ('id' in ref) {
    const game = env.snapshot.games[ref.id];
    if (!game) throw new Error('That game is not in this week’s data.');
    return game;
  }
  const ctx = { season: env.season, snapshot: env.snapshot };
  const found =
    ref.name === 'lastGame'
      ? lastGame(ctx, ref.team, ref.sport)
      : nextGame(ctx, ref.team, ref.sport);
  if (!found)
    throw new Error(
      `${school(env, ref.team)} has no ${ref.name === 'lastGame' ? 'final' : 'upcoming'} game in this week’s data.`,
    );
  return found;
}

export function playerIdFor(ref: PlayerRef, env: RundownEnv): string {
  if ('id' in ref) return ref.id;
  const found = topPlayer(
    { season: env.season, snapshot: env.snapshot },
    ref.team,
    ref.sport,
    ref.category,
  );
  if (!found)
    throw new Error(`${school(env, ref.team)} has no player stats this week. Choose a player.`);
  return found;
}

const gameTitle = (game: Game, env: RundownEnv) => {
  const away = school(env, game.awayTeamId);
  const homeName = school(env, game.homeTeamId);
  return game.score
    ? `${away} ${game.score.away}, ${homeName} ${game.score.home}`
    : `${away} at ${homeName}`;
};

export const playerName = (ref: PlayerRef, env: RundownEnv): string => {
  try {
    return (
      playerFor({ season: env.season, snapshot: env.snapshot }, playerIdFor(ref, env))
        ?.displayName ?? 'Unknown player'
    );
  } catch {
    return 'No player';
  }
};

const sourceLabel = (which: string) =>
  which === 'season' ? 'season' : which === 'last' ? 'last game' : 'chosen game';

const homeRef = <N extends 'lastGame' | 'nextGame'>(name: N, env: RundownEnv, sport: Sport) =>
  ({ name, team: homeTeamId(env), sport }) as const;

const firstLeader = (env: RundownEnv, sport: Sport | null): string | null => {
  const config = sport ? env.sports[sport]?.config : null;
  return config?.leaders ? (Object.keys(config.leaders)[0] ?? null) : null;
};

const Count = zod.number().int().min(1).max(6).nullable().default(null);
const countOf = (params: Record<string, unknown>) =>
  (params['count'] as number | null) ?? undefined;
const None = zod.object({});

export const KINDS: Readonly<Record<string, Kind>> = {
  'lower-third-name': {
    template: 'lower-third-name',
    label: 'Lower third: name',
    keywords: ['name', 'lower third', 'guest', 'host', 'title'],
    needsSport: false,
    params: zod.object({ team: zod.string().nullable().default(null) }),
    dataSchema: LowerThirdNameData,
    // A new name takes the home team's color, as in the design. The producer can pick another team or none.
    defaults: (env) => ({ team: homeTeamId(env) }),
    build: (item, params, env) =>
      nameFromInput({
        name: typed(item, 'name'),
        title: typed(item, 'title') || null,
        team: params['team'] ? (env.season.teams[params['team'] as string] ?? null) : null,
        assetUrl: env.assetUrl,
      }),
    title: (item) => `Lower third: ${typed(item, 'name') || '(no name yet)'}`,
  },

  'lower-third-topic': {
    template: 'lower-third-topic',
    label: 'Lower third: topic',
    keywords: ['topic', 'lower third', 'segment'],
    needsSport: false,
    params: zod.object({ team: zod.string().nullable().default(null) }),
    dataSchema: LowerThirdTopicData,
    defaults: () => ({ team: null }),
    build: (item, params, env) =>
      topicFromInput({
        topic: typed(item, 'topic'),
        label: typed(item, 'label') || null,
        team: params['team'] ? (env.season.teams[params['team'] as string] ?? null) : null,
        assetUrl: env.assetUrl,
      }),
    title: (item) => `Topic: ${typed(item, 'topic') || '(no topic yet)'}`,
  },

  'corner-bug': {
    template: 'corner-bug',
    label: 'Corner bug',
    keywords: ['bug', 'logo', 'corner', 'show'],
    needsSport: false,
    params: None,
    dataSchema: CornerBugData,
    defaults: () => ({}),
    build: (item, _p, env) => ({ logo: env.showLogo, label: typed(item, 'label') || null }),
    title: (item) => `Corner bug${typed(item, 'label') ? `: ${typed(item, 'label')}` : ''}`,
  },

  'full-screen-text': {
    template: 'full-screen-text',
    label: 'Full-screen text',
    keywords: ['quote', 'text', 'statement', 'stat', 'note', 'full screen'],
    needsSport: false,
    params: zod.object({
      kind: zod.enum(['quote', 'stat', 'note']).default('quote'),
      team: zod.string().nullable().default(null),
      /** A player of that team, shown in place of the logo. */
      player: zod.string().nullable().default(null),
    }),
    dataSchema: FullScreenTextData,
    defaults: () => ({ kind: 'quote', team: null, player: null }),
    build: (item, params, env) => {
      const team = params['team'] ? (env.season.teams[params['team'] as string] ?? null) : null;
      const who = params['player']
        ? (env.season.players[params['player'] as string] ??
          env.snapshot.guestPlayers[params['player'] as string])
        : undefined;
      const whoTeam = who ? env.season.teams[who.teamId] : undefined;
      const data = textFromInput({
        kind: params['kind'] as 'quote' | 'stat' | 'note',
        text: typed(item, 'text'),
        attribution: typed(item, 'attribution') || null,
        team,
        player: who && whoTeam ? { player: who, team: whoTeam } : null,
        assetUrl: env.assetUrl,
      });
      // A player brings their sport's background. Without one it is the item's Background choice.
      return data.player && who ? { ...data, sport: who.sport } : data;
    },
    title: (item, params) =>
      `${String(params['kind'])[0]!.toUpperCase()}${String(params['kind']).slice(1)}: ${typed(item, 'text').slice(0, 48) || '(no text yet)'}`,
  },

  'final-score': {
    template: 'final-score',
    label: 'Final score',
    keywords: ['final', 'score', 'result', 'game'],
    needsSport: true,
    params: zod.object({ game: GameRef }),
    dataSchema: FinalScoreData,
    defaults: (env, sport) => ({
      game: sport ? homeRef('lastGame', env, sport) : { id: '' },
    }),
    build(item, params, env) {
      sportInfo(env, item);
      const game = gameFor(params['game'] as GameRef, env);
      if (game.status === 'scheduled') throw new Error('That game has not been played yet.');
      return finalScoreFromGame({
        game,
        teams: env.season.teams,
        records: env.snapshot.records,
        headline: headlineOf(item),
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title(_item, params, env) {
      try {
        return `Final: ${gameTitle(gameFor(params['game'] as GameRef, env), env)}`;
      } catch {
        return 'Final score';
      }
    },
  },

  standings: {
    template: 'standings',
    label: 'Standings',
    keywords: ['standings', 'table', 'conference', 'rank'],
    needsSport: true,
    params: None,
    dataSchema: StandingsData,
    defaults: () => ({}),
    build(item, _p, env) {
      const s = sportInfo(env, item);
      const table = standingsFor({ season: env.season, snapshot: env.snapshot }, s.sport);
      if (!table) throw new Error(`There is no ${s.label} standings table this week.`);
      return standingsFromTable({
        standings: table,
        teams: env.season.teams,
        homeTeamId: homeTeamId(env),
        sportLabel: s.label,
        headline: headlineOf(item),
        assetUrl: env.assetUrl,
      });
    },
    title: (item, _p, env) =>
      `${item.sport ? (env.sports[item.sport]?.label ?? '') : ''} standings`.trim(),
  },

  'around-the-conference': {
    template: 'around-the-conference',
    label: 'Around the conference',
    keywords: ['around', 'conference', 'scores', 'scoreboard'],
    needsSport: true,
    params: None,
    dataSchema: AroundData,
    defaults: () => ({}),
    build(item, _p, env) {
      const s = sportInfo(env, item);
      const ctx = { season: env.season, snapshot: env.snapshot };
      const games = lastConferenceWeek(ctx, s.sport);
      if (games.length === 0) throw new Error('No conference games in the last seven days.');
      return aroundFromGames({
        games,
        teams: env.season.teams,
        homeTeamId: homeTeamId(env),
        title: standingsFor(ctx, s.sport)?.conference ?? home(env)?.conference ?? 'Conference',
        sportLabel: s.label,
        headline: headlineOf(item),
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title: (item, _p, env) =>
      `Around the conference: ${item.sport ? (env.sports[item.sport]?.label ?? '') : ''}`,
  },

  'upcoming-schedule': {
    template: 'upcoming-schedule',
    label: 'Upcoming schedule',
    keywords: ['schedule', 'upcoming', 'next games'],
    needsSport: true,
    params: zod.object({ team: zod.string().nullable().default(null), count: Count }),
    dataSchema: ScheduleData,
    defaults: () => ({ team: null, count: null }),
    build(item, params, env) {
      const s = sportInfo(env, item);
      const teamId = (params['team'] as string | null) ?? homeTeamId(env);
      const games = Object.values(env.snapshot.games).filter((g) => g.sport === s.sport);
      const count = countOf(params);
      return scheduleFromGames({
        teamId,
        games,
        teams: env.season.teams,
        records: env.snapshot.records.filter((r) => r.sport === s.sport),
        sportLabel: s.label,
        ...(count ? { count } : {}),
        headline: headlineOf(item),
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title: (_i, params, env) =>
      `Schedule: ${school(env, (params['team'] as string | null) ?? homeTeamId(env))}`,
  },

  'matchup-preview': {
    template: 'matchup-preview',
    label: 'Matchup preview',
    keywords: ['matchup', 'preview', 'versus', 'next game'],
    needsSport: true,
    params: zod.object({ game: GameRef }),
    dataSchema: MatchupData,
    defaults: (env, sport) => ({ game: sport ? homeRef('nextGame', env, sport) : { id: '' } }),
    build(item, params, env) {
      const s = sportInfo(env, item);
      const game = gameFor(params['game'] as GameRef, env);
      return matchupFromContext({
        ctx: { season: env.season, snapshot: env.snapshot },
        gameId: game.id,
        config: s.config,
        sportLabel: s.label,
        headline: headlineOf(item),
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title(_i, params, env) {
      try {
        return `Preview: ${gameTitle(gameFor(params['game'] as GameRef, env), env)}`;
      } catch {
        return 'Matchup preview';
      }
    },
  },

  'stat-leaders': {
    template: 'stat-leaders',
    label: 'Stat leaders',
    keywords: ['leaders', 'stat', 'top', 'points', 'rebounds', 'yards'],
    needsSport: true,
    params: zod.object({
      category: zod.string().min(1),
      scope: zod.enum(['team', 'conference', 'national']).default('team'),
      count: zod.number().int().min(1).max(5).nullable().default(null),
    }),
    dataSchema: LeadersData,
    defaults: (env, sport) => ({
      category: firstLeader(env, sport) ?? 'ppg',
      scope: 'team',
      count: null,
    }),
    build(item, params, env) {
      const s = sportInfo(env, item);
      const count = params['count'] as number | null;
      return leadersFromSnapshot({
        ctx: { season: env.season, snapshot: env.snapshot },
        sport: s.sport,
        category: params['category'] as string,
        scope: params['scope'] as 'team' | 'conference' | 'national',
        config: s.config,
        ...(count ? { count } : {}),
        sportLabel: s.label,
        headline: headlineOf(item),
        assetUrl: env.assetUrl,
      });
    },
    title: (_i, params) => `Leaders: ${String(params['category'])} (${String(params['scope'])})`,
  },

  'player-card': {
    template: 'player-card',
    label: 'Player card',
    keywords: ['player', 'card', 'stats', 'player of the week'],
    needsSport: true,
    params: zod.object({ player: PlayerRef, which: StatSource, count: Count }),
    dataSchema: PlayerCardData,
    defaults(env, sport) {
      const category = firstLeader(env, sport);
      return {
        player:
          sport && category
            ? { name: 'topPlayer', team: homeTeamId(env), sport, category }
            : { id: '' },
        which: 'season',
        count: null,
      };
    },
    build(item, params, env) {
      const s = sportInfo(env, item);
      const count = countOf(params);
      return playerCardFromContext({
        ctx: { season: env.season, snapshot: env.snapshot },
        playerId: playerIdFor(params['player'] as PlayerRef, env),
        which: params['which'] as string,
        config: s.config,
        ...(count ? { count } : {}),
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title: (_i, params, env) =>
      `${playerName(params['player'] as PlayerRef, env)} (${sourceLabel(String(params['which']))})`,
  },

  'head-to-head': {
    template: 'head-to-head',
    label: 'Head to head',
    keywords: ['head to head', 'versus', 'compare', 'players'],
    needsSport: true,
    params: zod.object({
      left: zod.object({ player: PlayerRef, which: StatSource }),
      right: zod.object({ player: PlayerRef, which: StatSource }),
      count: Count,
    }),
    dataSchema: HeadToHeadData,
    defaults(env, sport) {
      const category = firstLeader(env, sport);
      const home = homeTeamId(env);
      const next = sport
        ? nextGame({ season: env.season, snapshot: env.snapshot }, home, sport)
        : null;
      const opponent = next ? (next.homeTeamId === home ? next.awayTeamId : next.homeTeamId) : null;
      const ref = (team: string | null) =>
        sport && category && team ? { name: 'topPlayer', team, sport, category } : { id: '' };
      return {
        left: { player: ref(home), which: 'season' },
        right: { player: ref(opponent), which: 'season' },
        count: null,
      };
    },
    build(item, params, env) {
      const s = sportInfo(env, item);
      const side = (key: 'left' | 'right') => {
        const value = params[key] as { player: PlayerRef; which: string };
        return { playerId: playerIdFor(value.player, env), which: value.which };
      };
      const count = countOf(params);
      return headToHeadFromContext({
        ctx: { season: env.season, snapshot: env.snapshot },
        left: side('left'),
        right: side('right'),
        config: s.config,
        ...(count ? { count } : {}),
        sportLabel: s.label,
        timezone: env.timezone,
        assetUrl: env.assetUrl,
      });
    },
    title(_i, params, env) {
      const l = params['left'] as { player: PlayerRef };
      const r = params['right'] as { player: PlayerRef };
      return `${playerName(l.player, env)} vs ${playerName(r.player, env)}`;
    },
  },
};

export const KIND_LIST: readonly Kind[] = Object.values(KINDS);
