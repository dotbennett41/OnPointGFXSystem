import { Issue, Report, type Manifest, type SeasonData, type Sport } from '@extra-point/schema';
import { parseCsv } from './csv.ts';

// What the Review screen shows about the data: the weekly report, one season report per sport, and
// the crosswalk table. All plain files in the data folder, so a missing one is a note, not a crash.

export interface CrosswalkEntry {
  sport: string;
  ourId: string;
  school: string;
  conference: string;
  espnId: string;
  /** The key to add to `confirmed` in config/teams.json, for example "football:48". */
  confirmAs: string;
  confirmed: boolean;
}

export interface ReviewReports {
  weekly: Report | null;
  seasonReports: Report[];
  crosswalk: CrosswalkEntry[];
  /** Files that could not be read, in words. */
  problems: string[];
}

export interface LoadReportsOptions {
  /** Absolute URL of the data folder, ending in a slash. */
  base: string;
  manifest: Manifest;
  season: SeasonData;
  sports: readonly Sport[];
  fetchImpl?: typeof fetch;
}

export function parseCrosswalk(text: string): CrosswalkEntry[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const col = (name: string) => header.indexOf(name);
  const at = {
    sport: col('sport'),
    ourId: col('our id'),
    school: col('school'),
    conference: col('conference'),
    espnId: col('ESPN id'),
    confirmAs: col('confirm as'),
    confirmed: col('confirmed'),
  };
  if (Object.values(at).some((i) => i < 0)) return [];
  return rows.map((r) => ({
    sport: r[at.sport] ?? '',
    ourId: r[at.ourId] ?? '',
    school: r[at.school] ?? '',
    conference: r[at.conference] ?? '',
    espnId: r[at.espnId] ?? '',
    confirmAs: r[at.confirmAs] ?? '',
    confirmed: /^(true|yes|y|1)$/i.test(r[at.confirmed] ?? ''),
  }));
}

export async function loadReports(options: LoadReportsOptions): Promise<ReviewReports> {
  const get = options.fetchImpl ?? fetch.bind(globalThis);
  const at = (path: string) => new URL(path, options.base).href;
  const problems: string[] = [];

  async function json(path: string, what: string, optional = false): Promise<Report | null> {
    try {
      const response = await get(at(path));
      if (!response.ok) {
        if (!optional) problems.push(`${what} is missing (HTTP ${response.status}).`);
        return null;
      }
      const parsed = Report.safeParse(await response.json());
      if (!parsed.success) {
        problems.push(`${what} is not in the expected format.`);
        return null;
      }
      return parsed.data;
    } catch {
      if (!optional) problems.push(`Could not read ${what}.`);
      return null;
    }
  }

  const season = options.season.meta.season;
  const [weekly, ...seasonReports] = await Promise.all([
    json(options.manifest.report, 'The weekly report'),
    ...options.sports.map((sport) =>
      json(`season/${season}-${sport}.report.json`, `The ${sport} season report`, true),
    ),
  ]);

  let crosswalk: CrosswalkEntry[] = [];
  try {
    const response = await get(at(`season/${season}-crosswalk.csv`));
    if (response.ok) crosswalk = parseCrosswalk(await response.text());
  } catch {
    // Older data has no crosswalk file; nothing to confirm then.
  }
  return {
    weekly,
    seasonReports: seasonReports.filter((r): r is Report => r !== null),
    crosswalk,
    problems,
  };
}

export interface IssueRow extends Issue {
  /** Which report it came from. */
  from: 'weekly' | 'season';
}

export interface IssueGroup {
  sport: Sport | null;
  issues: IssueRow[];
  errors: number;
  warnings: number;
}

/**
 * Every error and warning from the weekly and season reports, grouped by sport (the ones with no
 * sport last), errors before warnings, the same problem in both reports shown once.
 */
export function groupIssues(
  reports: Pick<ReviewReports, 'weekly' | 'seasonReports'>,
): IssueGroup[] {
  const seen = new Set<string>();
  const rows: IssueRow[] = [];
  const add = (report: Report, from: IssueRow['from']) => {
    for (const issue of report.issues) {
      const key = [issue.severity, issue.code, issue.message, issue.sport, issue.entity].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ ...issue, from });
    }
  };
  if (reports.weekly) add(reports.weekly, 'weekly');
  for (const r of reports.seasonReports) add(r, 'season');

  const bySport = new Map<Sport | null, IssueRow[]>();
  for (const row of rows) bySport.set(row.sport, [...(bySport.get(row.sport) ?? []), row]);
  const groups: IssueGroup[] = [...bySport.entries()].map(([sport, issues]) => {
    issues.sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
    return {
      sport,
      issues,
      errors: issues.filter((i) => i.severity === 'error').length,
      warnings: issues.filter((i) => i.severity === 'warning').length,
    };
  });
  return groups.sort(
    (a, b) =>
      Number(a.sport === null) - Number(b.sport === null) ||
      b.errors - a.errors ||
      String(a.sport).localeCompare(String(b.sport)),
  );
}

export const unconfirmed = (crosswalk: readonly CrosswalkEntry[]) =>
  crosswalk.filter((c) => !c.confirmed);

/** The lines the student lead pastes into `confirmed` in config/teams.json. */
export function confirmedKeysText(entries: readonly CrosswalkEntry[]): string {
  return entries.map((e) => `"${e.confirmAs}"`).join(',\n');
}
