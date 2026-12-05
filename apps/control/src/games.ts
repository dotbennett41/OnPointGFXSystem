import type { Game, SeasonData, Snapshot } from '@extra-point/schema';
import { formatWhen } from '@extra-point/templates/src/data.ts';

// The list the producer picks a game from. Games the show cares about come first.

export interface GameRow {
  game: Game;
  /** "LIB 71 at WKU 78" or "WKU at MTSU". */
  title: string;
  /** "Final · Fri, Dec 4" or "Sat, Dec 12 · 7:00 PM CT". */
  detail: string;
  involvesHome: boolean;
}

export interface GameGroups {
  /** Finished and in-progress games, newest first. */
  played: GameRow[];
  /** Scheduled, postponed and canceled games, soonest first. */
  upcoming: GameRow[];
  /** Games dropped because a team is missing from the season data. */
  skipped: number;
}

const STATUS_WORD: Record<Game['status'], string> = {
  final: 'Final',
  in_progress: 'In progress',
  scheduled: 'Scheduled',
  postponed: 'Postponed',
  canceled: 'Canceled',
};

export function listGames(
  snapshot: Snapshot,
  season: SeasonData,
  options: { timezone: string; homeTeamOnly: boolean; limit?: number },
): GameGroups {
  const limit = options.limit ?? 30;
  const home = snapshot.meta.homeTeamId;
  const played: GameRow[] = [];
  const upcoming: GameRow[] = [];
  let skipped = 0;

  for (const game of Object.values(snapshot.games)) {
    const away = season.teams[game.awayTeamId];
    const host = season.teams[game.homeTeamId];
    if (!away || !host) {
      skipped++;
      continue;
    }
    const involvesHome = game.homeTeamId === home || game.awayTeamId === home;
    if (options.homeTeamOnly && !involvesHome) continue;

    const when = formatWhen(game.date, options.timezone);
    const isPlayed = game.status === 'final' || game.status === 'in_progress';
    const score = (n: number | undefined) => (isPlayed && n !== undefined ? ` ${n}` : '');
    const title = `${away.abbrev}${score(game.score?.away)} at ${host.abbrev}${score(game.score?.home)}`;
    const detail = [
      STATUS_WORD[game.status],
      game.status === 'scheduled' ? `${when.date} · ${when.time}` : when.date,
    ].join(' · ');
    (isPlayed ? played : upcoming).push({ game, title, detail, involvesHome });
  }

  played.sort((a, b) => b.game.date.localeCompare(a.game.date));
  upcoming.sort((a, b) => a.game.date.localeCompare(b.game.date));
  return { played: played.slice(0, limit), upcoming: upcoming.slice(0, limit), skipped };
}
