import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Player, type Sport, type Team } from '@extra-point/schema';
import { slugify } from '../../season/teams.ts';
import { parseCsv } from './csv.ts';

// config/manual/<sport>.csv: players and corrections kept by hand. A filled cell always wins
// over what a feed says; an empty cell leaves the feed's value alone. One row per player.
//
//   team         our team id (wku, liberty). Empty means the home team.
//   id           an existing player id, to be exact about who a row changes. Optional.
//   jersey, firstName, lastName, displayName, position, classYear, hometown, height
//   headshot     a file name in config/manual/headshots/ (used by the headshot step)
//   remove       yes, to take the matched player off the roster (someone who left)
const COLUMNS = [
  'team',
  'id',
  'jersey',
  'firstName',
  'lastName',
  'displayName',
  'position',
  'classYear',
  'hometown',
  'height',
  'headshot',
  'remove',
] as const;
type Column = (typeof COLUMNS)[number];
export type ManualRow = Record<Column, string> & { line: number };

export interface ManualRoster {
  rows: ManualRow[];
  warnings: string[];
}

const FILE = (dir: string, sport: Sport) => path.join(dir, `${sport}.csv`);

// Reads the sport's file. No file is normal and gives no rows. A bad header or row is a
// warning, and the rest of the file is still used.
export async function readManualRoster(dir: string, sport: Sport): Promise<ManualRoster> {
  let text: string;
  try {
    text = await readFile(FILE(dir, sport), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { rows: [], warnings: [] };
    throw error;
  }
  const table = parseCsv(text);
  const header = table[0];
  if (!header) return { rows: [], warnings: [] };

  const warnings: string[] = [];
  const index = new Map<Column, number>();
  header.forEach((name, i) => {
    const key = COLUMNS.find((c) => c.toLowerCase() === name.trim().toLowerCase());
    if (key) index.set(key, i);
    else if (name.trim() !== '')
      warnings.push(`config/manual/${sport}.csv: the column "${name.trim()}" is not used`);
  });

  const rows: ManualRow[] = [];
  table.slice(1).forEach((cells, n) => {
    const row = { line: n + 2 } as ManualRow;
    for (const column of COLUMNS) row[column] = (cells[index.get(column) ?? -1] ?? '').trim();
    rows.push(row);
  });
  return { rows, warnings };
}

const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function nameOf(row: ManualRow): { first: string; last: string; display: string } {
  const display = row.displayName || `${row.firstName} ${row.lastName}`.trim();
  const words = display.split(/\s+/).filter(Boolean);
  return {
    first: row.firstName || words[0] || '',
    last: row.lastName || words.slice(1).join(' ') || words[0] || '',
    display,
  };
}

export interface ApplyResult {
  players: Record<string, Player>;
  warnings: string[];
  added: number;
  changed: number;
  removed: number;
  /** The headshot file each touched player was given in the CSV, by player id. */
  headshotFiles: Record<string, string>;
}

// Puts the rows on top of the players the feeds gave. A row finds its player by id, then by
// name, then by jersey number; a row that finds nobody adds a new player.
export function applyManualRoster(options: {
  rows: readonly ManualRow[];
  players: Readonly<Record<string, Player>>;
  teams: Readonly<Record<string, Team>>;
  homeTeamId: string;
  sport: Sport;
  season: string;
  fetchedAt: string;
}): ApplyResult {
  const { sport } = options;
  const players = { ...options.players };
  const warnings: string[] = [];
  const headshotFiles: Record<string, string> = {};
  const file = `config/manual/${sport}.csv`;
  let added = 0;
  let changed = 0;
  let removed = 0;

  for (const row of options.rows) {
    const where = `${file} line ${row.line}`;
    const teamId = row.team || options.homeTeamId;
    if (!options.teams[teamId]) {
      warnings.push(
        `${where}: "${teamId}" is not a team in the season data, so the row was skipped`,
      );
      continue;
    }
    const inTeam = Object.values(players).filter((p) => p.teamId === teamId && p.sport === sport);
    const name = nameOf(row);

    let match: Player | undefined;
    if (row.id) {
      match = players[row.id];
      if (!match) {
        warnings.push(`${where}: no player has the id "${row.id}", so the row was skipped`);
        continue;
      }
    } else if (name.display) {
      match = inTeam.find((p) => clean(p.displayName) === clean(name.display));
    }
    if (!match && row.jersey) {
      match = inTeam.find((p) => p.jersey === row.jersey);
      if (match && name.display && clean(match.displayName) !== clean(name.display)) {
        warnings.push(
          `${where}: #${row.jersey} matched ${match.displayName} by jersey number, so the name was changed to ${name.display}. Add the id column to be exact`,
        );
      }
    }

    if (/^(yes|y|true|1|x)$/i.test(row.remove)) {
      if (!match) {
        warnings.push(`${where}: nobody on the roster matches, so there is no one to remove`);
      } else {
        delete players[match.id];
        removed++;
      }
      continue;
    }

    if (!match && !name.display) {
      warnings.push(`${where}: no name, id or known jersey number, so the row was skipped`);
      continue;
    }

    const base: Player = match ?? {
      id: newId(players, teamId, sport, name.display),
      teamId,
      sport,
      season: options.season,
      firstName: name.first,
      lastName: name.last,
      displayName: name.display,
      jersey: null,
      position: null,
      classYear: null,
      hometown: null,
      height: null,
      headshot: { cutout: null, original: null, source: null },
      prov: { source: 'manual', fetchedAt: options.fetchedAt },
    };
    const nameChanged = Boolean(row.firstName || row.lastName || row.displayName);
    const next: Player = {
      ...base,
      firstName: row.firstName || (nameChanged ? name.first : base.firstName),
      lastName: row.lastName || (nameChanged ? name.last : base.lastName),
      displayName: nameChanged ? name.display : base.displayName,
      jersey: row.jersey || base.jersey,
      position: row.position || base.position,
      classYear: row.classYear || base.classYear,
      hometown: row.hometown || base.hometown,
      height: row.height || base.height,
      prov: match
        ? { source: 'espn+manual', fetchedAt: options.fetchedAt }
        : { source: 'manual', fetchedAt: options.fetchedAt },
    };
    const checked = Player.safeParse(next);
    if (!checked.success) {
      warnings.push(
        `${where}: ${checked.error.issues[0]?.message ?? 'unreadable'}, so the row was skipped`,
      );
      continue;
    }
    players[checked.data.id] = checked.data;
    if (match) changed++;
    else added++;
    if (row.headshot) headshotFiles[checked.data.id] = row.headshot;
  }
  return { players, warnings, added, changed, removed, headshotFiles };
}

// A new player's id is made from the name, so it stays the same on every rerun. A second
// player with the same name gets a number.
function newId(
  players: Readonly<Record<string, Player>>,
  teamId: string,
  sport: Sport,
  displayName: string,
): string {
  const base = `${teamId}-${sport}-m-${slugify(displayName)}`;
  let id = base;
  for (let n = 2; players[id]; n++) id = `${base}-${n}`;
  return id;
}
