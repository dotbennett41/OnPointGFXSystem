import type { EspnSport } from './endpoints.ts';

// What is recorded in fixtures/espn/ for each sport. Used by the recording script and by the
// fake ESPN the tests talk to, so the two cannot drift apart. Each sport records:
// WKU, two other teams from the recorded scoreboard day, WKU's schedule and roster, and that one
// conference scoreboard day. Pick a day with a final WKU game on it, so the fixture exercises a
// finished game. `now` is a time inside that day's pull window, for weekly tests.
export interface RecordingPlan {
  groupId: string;
  home: string;
  /** Two other team ids to record. Left out, the script takes them from the scoreboard. */
  others?: string[];
  day: string;
  now: string;
  /** Conference standings are recorded and used for membership. */
  standings: boolean;
  /** Seasons whose core-API conference team list is recorded, newest first. */
  memberYears: number[];
  /** ESPN athlete ids whose season stats are recorded. */
  statAthletes?: string[];
  /**
   * ESPN event ids whose box scores are recorded. Only the box score and header are kept: the
   * rest of ESPN's summary (plays, odds, news) is half a megabyte nothing here reads.
   */
  boxScores?: string[];
}

export const RECORDING_PLANS: Partial<Record<EspnSport, RecordingPlan>> = {
  mbb: {
    groupId: '11',
    home: '98',
    others: ['242', '2534'],
    day: '20261204',
    now: '2026-12-05T15:00:00.000Z',
    standings: true,
    memberYears: [],
    statAthletes: ['5460050', '5313164', '5312342'],
    // WKU against Belmont, 2026-12-01.
    boxScores: ['401920762'],
  },
  wbb: {
    groupId: '11',
    home: '98',
    others: ['2097', '55'],
    day: '20261202',
    now: '2026-12-05T15:00:00.000Z',
    standings: true,
    memberYears: [],
    statAthletes: ['5313020', '5239999'],
    // WKU against Morehead State.
    boxScores: ['401927960'],
  },
  football: {
    groupId: '12',
    home: '98',
    day: '20261114',
    now: '2026-11-15T15:00:00.000Z',
    standings: true,
    memberYears: [],
    // Brock Glenn (QB), Geajorm Akpaloo (LB), Moussa Barry (WR), Karl Campbell (kicker) and
    // Jackson Smith (punter).
    statAthletes: ['4920158', '5193652', '5095915', '5394214', '4806380'],
    // WKU against Kennesaw State, 2026-11-28.
    boxScores: ['401870804'],
  },
  volleyball: {
    groupId: '57',
    home: '98',
    day: '20261121',
    now: '2026-11-22T15:00:00.000Z',
    standings: true,
    memberYears: [],
  },
  // Baseball and softball have no standings table before their season, so membership comes from
  // the core API: the new season's list is empty, so the previous season's is used.
  baseball: {
    groupId: '50',
    home: '84',
    day: '20260516',
    now: '2026-05-17T15:00:00.000Z',
    standings: false,
    memberYears: [2027, 2026],
  },
  softball: {
    groupId: '60',
    home: '496',
    day: '20260507',
    now: '2026-05-08T15:00:00.000Z',
    standings: false,
    memberYears: [2027, 2026],
  },
  // ESPN's soccer feed has no conference table and no member list. Members are found from each
  // team's own page, which names the conference.
  wsoccer: {
    groupId: '27',
    home: '20324',
    day: '20261108',
    now: '2026-11-09T15:00:00.000Z',
    standings: true,
    memberYears: [2026, 2025],
  },
};
