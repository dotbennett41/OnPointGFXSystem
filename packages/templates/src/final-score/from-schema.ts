import type { Game, Sport, Team, TeamRecord } from '@extra-point/schema';
import type { FinalScoreData, LineScore, Side } from './data.ts';

// Turns schema entities into the template's data. This is the only place a template touches
// the schema, and it runs in the control app, so the output page never needs the season file.

export interface FinalScoreInput {
  game: Game;
  teams: Readonly<Record<string, Team>>;
  records: readonly TeamRecord[];
  /** Typed by the producer. */
  headline?: string | null;
  /** IANA zone for the date and time, for example America/New_York. */
  timezone: string;
  /** Turns a season-data path such as assets/logos/wku.png into a URL the output can load. */
  assetUrl?: (path: string) => string;
}

// Regulation periods per sport, to tell overtime and extra innings from a normal game.
const REGULATION: Partial<Record<Sport, number>> = {
  football: 4,
  mbb: 2,
  wbb: 4,
  wsoccer: 2,
  baseball: 9,
  softball: 7,
};
const INNINGS: readonly Sport[] = ['baseball', 'softball'];

/** "FINAL", "FINAL/OT", "FINAL/2OT", "FINAL/10" for extra innings. */
export function statusLabel(game: Game): string {
  switch (game.status) {
    case 'final': {
      const regulation = REGULATION[game.sport];
      const periods = game.periods?.length ?? 0;
      if (!regulation || periods <= regulation) return 'FINAL';
      if (INNINGS.includes(game.sport)) return `FINAL/${periods}`;
      const extra = periods - regulation;
      return extra === 1 ? 'FINAL/OT' : `FINAL/${extra}OT`;
    }
    case 'in_progress':
      return 'IN PROGRESS';
    case 'scheduled':
      return 'SCHEDULED';
    case 'postponed':
      return 'POSTPONED';
    case 'canceled':
      return 'CANCELED';
  }
}

function periodLabels(sport: Sport, count: number): string[] {
  const regulation = REGULATION[sport];
  return Array.from({ length: count }, (_, i) => {
    if (!regulation || INNINGS.includes(sport) || i < regulation) return String(i + 1);
    const extra = i - regulation + 1;
    return extra === 1 ? 'OT' : `${extra}OT`;
  });
}

function lineScore(game: Game): LineScore | null {
  // Volleyball periods are sets, which do not add up to the score, so no line score there.
  if (!game.periods || game.periods.length === 0 || game.sport === 'volleyball') return null;
  return {
    labels: periodLabels(game.sport, game.periods.length),
    away: game.periods.map((p) => p.away),
    home: game.periods.map((p) => p.home),
  };
}

const winLoss = (w: { wins: number; losses: number; ties: number | null }) =>
  w.ties === null ? `${w.wins}-${w.losses}` : `${w.wins}-${w.losses}-${w.ties}`;

/** "Sat, Dec 5" and "7:00 PM ET" in the given zone. */
export function formatWhen(iso: string, timeZone: string): { date: string; time: string } {
  const at = new Date(iso);
  const date = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(at);
  const time = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  })
    .format(at)
    .replace(/\b(E[SD]T)\b/, 'ET')
    .replace(/\b(C[SD]T)\b/, 'CT');
  return { date, time };
}

export function finalScoreFromGame(input: FinalScoreInput): FinalScoreData {
  const { game, teams, records } = input;
  const assetUrl = input.assetUrl ?? ((path: string) => path);

  const side = (teamId: string, score: number | null): Side => {
    const team = teams[teamId];
    if (!team) throw new Error(`Team ${teamId} is not in the season data`);
    const record = records.find((r) => r.teamId === teamId && r.sport === game.sport);
    return {
      name: team.school,
      shortName: team.shortName,
      abbrev: team.abbrev,
      logo: team.logos.primary ? assetUrl(team.logos.primary) : null,
      logoOnDark: team.logos.onDark ? assetUrl(team.logos.onDark) : null,
      logoOnColor: team.logos.onColor ? assetUrl(team.logos.onColor) : null,
      colors: team.colors,
      record: record ? winLoss(record.overall) : null,
      score,
    };
  };

  // Two lines, always: the date (and the time of a game not played yet) on the first, the venue on
  // the second. The template draws each on a line of its own.
  const when = formatWhen(game.date, input.timezone);
  const day = [
    when.date,
    game.status === 'scheduled' || game.status === 'postponed'
      ? game.status === 'scheduled'
        ? when.time
        : null
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const detail = [day, game.venue].filter(Boolean).join('\n');

  return {
    status: game.status,
    statusLabel: statusLabel(game),
    away: side(game.awayTeamId, game.score?.away ?? null),
    home: side(game.homeTeamId, game.score?.home ?? null),
    lineScore: lineScore(game),
    detail: detail || null,
    headline: input.headline?.trim() || null,
  };
}
