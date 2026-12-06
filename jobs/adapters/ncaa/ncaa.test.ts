import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Team } from '@extra-point/schema';
import type { Client } from '../shared/http.ts';
import { matchNcaaTeam, normalizeSchool } from './names.ts';
import { NcaaAdapterError, fetchNcaaStandings } from './standings.ts';

const recorded = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/ncaa/${name}`, import.meta.url), 'utf8'));

// The Conference USA teams as season setup wrote them (school | short name | abbreviation).
const CUSA = [
  ['wku', 'Western Kentucky', 'Western KY', 'WKU'],
  ['mtsu', 'Middle Tennessee', 'MTSU', 'MTSU'],
  ['kennesaw-state', 'Kennesaw State', 'Kennesaw St', 'KENN'],
  ['fiu', 'Florida International', 'FIU', 'FIU'],
  ['missouri-state', 'Missouri State', 'Missouri St', 'MOST'],
  ['delaware', 'Delaware', 'Delaware', 'DEL'],
  ['liberty', 'Liberty', 'Liberty', 'LIB'],
  ['jacksonville-state', 'Jacksonville State', 'Jax State', 'JXST'],
  ['sam-houston', 'Sam Houston', 'Sam Houston', 'SHSU'],
  ['new-mexico-state', 'New Mexico State', 'New Mexico St', 'NMSU'],
  ['louisiana-tech', 'Louisiana Tech', 'Louisiana Tech', 'LT'],
] as const;
const teams: Team[] = CUSA.map(([id, school, shortName, abbrev]) => ({
  id,
  school,
  shortName,
  abbrev,
  mascot: null,
  conference: 'Conference USA',
  colors: { primary: null, secondary: null },
  logos: { primary: null, onDark: null, onLight: null },
  sourceIds: {},
  prov: { source: 'espn', fetchedAt: '2026-12-05T15:00:00.000Z' },
}));

describe('school names', () => {
  it('reads ncaa.com’s abbreviations as the words they stand for', () => {
    expect(normalizeSchool('Western Ky.')).toBe('western kentucky');
    expect(normalizeSchool('Middle Tenn.')).toBe('middle tennessee');
    expect(normalizeSchool('Texas A&M')).toBe('texas a and m');
    expect(normalizeSchool("St. John's")).toBe('state john s');
  });

  it('matches every Conference USA school on ncaa.com to our team, with no hand help', () => {
    const names: [string, string][] = [
      ['Western Ky.', 'wku'],
      ['Middle Tenn.', 'mtsu'],
      ['Kennesaw St.', 'kennesaw-state'],
      ['FIU', 'fiu'],
      ['Missouri St.', 'missouri-state'],
      ['Delaware', 'delaware'],
      ['Liberty', 'liberty'],
      ['Jacksonville St.', 'jacksonville-state'],
      ['Sam Houston', 'sam-houston'],
      ['New Mexico St.', 'new-mexico-state'],
    ];
    for (const [name, id] of names) expect(matchNcaaTeam(name, teams), name).toBe(id);
  });

  it('does not guess: an unknown school, or two schools with one name, match nothing', () => {
    expect(matchNcaaTeam('Ga. Southern', teams)).toBeNull();
    const twin = { ...teams[0]!, id: 'wku-2' };
    expect(matchNcaaTeam('Western Ky.', [...teams, twin])).toBeNull();
  });

  it('lets a hand-kept alias win', () => {
    expect(matchNcaaTeam('Ga. Southern', teams, { 'Ga. Southern': 'georgia-southern' })).toBe(
      'georgia-southern',
    );
    expect(matchNcaaTeam('Liberty', teams, { Liberty: 'someone-else' })).toBe('someone-else');
  });
});

describe('fetchNcaaStandings', () => {
  const clientFor = (body: unknown): Client => ({
    getJson: () => Promise.resolve(body),
    getBytes: () => Promise.reject(new Error('not used')),
  });
  const options = { base: 'http://ncaa.test', conference: 'CUSA', teams };

  it('reads the recorded men’s basketball table into our teams', async () => {
    const result = await fetchNcaaStandings(
      clientFor(recorded('standings-basketball-men-d1.json')),
      {
        ...options,
        path: 'basketball-men/d1',
      },
    );
    expect(result.unmatched).toEqual([]);
    expect(result.skipped).toBe(0);
    expect(result.rows).toHaveLength(10);
    const wku = result.rows.find((r) => r.teamId === 'wku');
    expect(wku?.overall.wins).toBeGreaterThan(0);
    expect(wku?.conference).toEqual({ wins: 0, losses: 0, ties: null });
    expect(wku?.streak).toMatch(/^(Won|Lost) \d+$/);
    expect(result.updated).toMatch(/2026/);
  });

  it('reads the recorded football table too', async () => {
    const result = await fetchNcaaStandings(clientFor(recorded('standings-football-fbs.json')), {
      ...options,
      path: 'football/fbs',
    });
    expect(result.rows.map((r) => r.teamId)).toContain('wku');
    expect(result.rows).toHaveLength(10);
  });

  it('lists the schools it could not match, and carries on with the rest', async () => {
    const result = await fetchNcaaStandings(
      clientFor(recorded('standings-basketball-men-d1.json')),
      {
        ...options,
        path: 'basketball-men/d1',
        teams: teams.filter((t) => t.id !== 'liberty'),
      },
    );
    expect(result.unmatched).toEqual(['Liberty']);
    expect(result.rows).toHaveLength(9);
  });

  it('skips a row it cannot read and counts it', async () => {
    const body = {
      data: [
        {
          conference: 'CUSA',
          standings: [
            {
              School: 'Liberty',
              'Conference W': '1',
              'Conference L': '0',
              'Overall W': '5',
              'Overall L': '2',
            },
            {
              School: 'Delaware',
              'Conference W': '—',
              'Conference L': '0',
              'Overall W': '5',
              'Overall L': '2',
            },
            { nonsense: true },
          ],
        },
      ],
    };
    const result = await fetchNcaaStandings(clientFor(body), { ...options, path: 'x' });
    expect(result.rows.map((r) => r.teamId)).toEqual(['liberty']);
    expect(result.skipped).toBe(2);
  });

  it('fails clearly when the response changes shape or the conference is gone', async () => {
    await expect(
      fetchNcaaStandings(clientFor({ rows: [] }), { ...options, path: 'x' }),
    ).rejects.toThrow(/response shape changed/);
    await expect(
      fetchNcaaStandings(clientFor(recorded('standings-basketball-men-d1.json')), {
        ...options,
        path: 'x',
        conference: 'Conference USA',
      }),
    ).rejects.toThrow(/no conference named "Conference USA". It lists: CUSA, Sun Belt/);
    await expect(
      fetchNcaaStandings(clientFor({}), { ...options, path: 'x' }),
    ).rejects.toBeInstanceOf(NcaaAdapterError);
  });
});
