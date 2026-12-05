// Dates for the weekly job. The show lives on Eastern time, so "today" and "this week"
// are the Eastern calendar date, whatever time zone the runner is in.

/** The calendar date in a time zone, as YYYY-MM-DD. */
export function localDate(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at);
}

/** ISO week id such as 2026-W49, from the date in the show's time zone. */
export function weekId(at: Date, timeZone: string): string {
  const [y, m, d] = localDate(at, timeZone).split('-').map(Number) as [number, number, number];
  const day = new Date(Date.UTC(y, m - 1, d));
  // The ISO week belongs to the year of its Thursday.
  const weekday = day.getUTCDay() || 7;
  day.setUTCDate(day.getUTCDate() + 4 - weekday);
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7);
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

/** YYYYMMDD for today and each of the days back, oldest first, in the show's time zone. */
export function scoreboardDates(now: Date, daysBack: number, timeZone: string): string[] {
  const [y, m, d] = localDate(now, timeZone).split('-').map(Number) as [number, number, number];
  const dates: string[] = [];
  for (let back = daysBack; back >= 0; back--) {
    // Noon UTC of the calendar day avoids daylight-saving edges.
    const noon = new Date(Date.UTC(y, m - 1, d - back, 12));
    dates.push(noon.toISOString().slice(0, 10).replaceAll('-', ''));
  }
  return dates;
}

/** A sortable, file-name-safe timestamp: 20261205T150000Z. */
export function fileStamp(at: Date): string {
  return at
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
}
