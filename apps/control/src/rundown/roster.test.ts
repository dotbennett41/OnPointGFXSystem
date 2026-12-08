import { describe, expect, it } from 'vitest';
import { SeasonData, Snapshot } from '@extra-point/schema';
import type { CardStatsConfig } from '@extra-point/templates/src/data.ts';
import mbbConfig from '../../../../config/stats/mbb.json' with { type: 'json' };
import seasonJson from '../../../../fixtures/season-basic.json' with { type: 'json' };
import snapshotJson from '../../../../fixtures/snapshot-basic.json' with { type: 'json' };
import type { RundownEnv } from './env.ts';
import { KINDS } from './kinds.ts';
import { newItem, type RundownItem } from './item.ts';
import {
  judgePlayer,
  nextOnTeam,
  playerIdOn,
  rosterFor,
  sameTeamAsLeft,
  searchPlayers,
  teamsWithPlayers,
  withPlayer,
} from './roster.ts';

const env: RundownEnv = {
  season: SeasonData.parse(seasonJson),
  snapshot: Snapshot.parse(snapshotJson),
  timezone: 'America/Chicago',
  assetUrl: (p) => `/data/${p}`,
  showLogo: '/logo.svg',
  sports: { mbb: { label: "Men's basketball", config: mbbConfig as unknown as CardStatsConfig } },
};
const make = (template: string): RundownItem =>
  newItem('x', template, 'mbb', KINDS[template]!.defaults(env, 'mbb'));

describe('rosters', () => {
  it('lists a team by jersey number, 00 first, and says who has no number', () => {
    const wku = rosterFor(env, 'wku', 'mbb');
    expect(wku.map((r) => r.jersey)).toEqual(['00', '12', '24']);
    expect(wku[0]).toMatchObject({ name: 'Christopher Vandenberghe', position: 'F' });
  });

  it('offers the home team first, then the others by name', () => {
    const teams = teamsWithPlayers(env, 'mbb');
    expect(teams[0]).toEqual({ id: 'wku', label: 'Western Kentucky' });
    expect(teams.map((t) => t.id)).toContain('liberty');
  });

  it('finds a player by any words of the name or the team', () => {
    expect(searchPlayers(env, 'mbb', 'hale').map((r) => r.name)).toEqual(['Marcus Hale']);
    expect(searchPlayers(env, 'mbb', 'liberty sam').map((r) => r.id)).toEqual(['liberty-mbb-0003']);
    expect(searchPlayers(env, 'mbb', '  ')).toEqual([]);
  });
});

describe('choosing a player', () => {
  it('puts a person on one side of a Head to head and leaves the other and the stats source alone', () => {
    const item = make('head-to-head');
    const next = withPlayer(item, 'right', 'wku-mbb-0024');
    expect((next.params['right'] as { player: unknown }).player).toEqual({ id: 'wku-mbb-0024' });
    expect(next.params['left']).toEqual(item.params['left']);
    expect((next.params['right'] as { which: string }).which).toBe('season');
    expect(item.params['right']).not.toEqual(next.params['right']);
  });

  it('puts a person on a Player card', () => {
    const next = withPlayer(make('player-card'), null, 'liberty-mbb-0003');
    expect(playerIdOn(next, null, env)).toBe('liberty-mbb-0003');
  });

  it('judges a player before they are picked: ready, a gap, or not drawable', () => {
    const card = make('player-card');
    expect(judgePlayer(card, null, 'wku-mbb-0012', env).status).toBe('ready');
    const noPhoto = judgePlayer(card, null, 'wku-mbb-0000', env);
    expect(['warning', 'blocked']).toContain(noPhoto.status);
    expect(noPhoto.reason).toBeTruthy();
    // Judging never changes the item.
    expect(playerIdOn(card, null, env)).toBe('wku-mbb-0012');
  });
});

describe('fast duplicates', () => {
  it('moves to the next player on the same team in jersey order, and wraps round', () => {
    const card = withPlayer(make('player-card'), null, 'wku-mbb-0012');
    expect(nextOnTeam(card, null, env)).toBe('wku-mbb-0024');
    expect(nextOnTeam(withPlayer(card, null, 'wku-mbb-0024'), null, env)).toBe('wku-mbb-0000');
  });

  it('has no next player on a team of one', () => {
    const card = withPlayer(make('player-card'), null, 'liberty-mbb-0003');
    expect(nextOnTeam(card, null, env)).toBeNull();
  });

  it('moves the right player of a Head to head onto the left player’s team, as someone else', () => {
    const item = withPlayer(
      withPlayer(make('head-to-head'), 'left', 'wku-mbb-0012'),
      'right',
      'liberty-mbb-0003',
    );
    expect(sameTeamAsLeft(item, env)).toBe('wku-mbb-0000');
  });
});
