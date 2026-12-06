import path from 'node:path';
import type { Player, SeasonData, Sport } from '@extra-point/schema';
import { parseOrThrow } from '../adapters/espn/collect.ts';
import { rosterUrl, type EspnSport } from '../adapters/espn/endpoints.ts';
import { EspnAthlete, EspnRosterResponse } from '../adapters/espn/types.ts';
import type { Client } from '../adapters/shared/http.ts';
import type { Scope } from '../shared/config.ts';
import { readJsonFile, writeJsonFile } from '../shared/files.ts';
import type { CutoutFn } from '../season/cutout.ts';
import { processHeadshots } from '../season/headshots.ts';
import { flatten } from '../season/roster.ts';

// The one image step the weekly pull has: for each WKU player with no headshot, check whether
// ESPN has posted one since season setup, and if so download it and make the cutout. Everything
// else the pull fetches is data, not pictures.
//
// Each player is checked once a week, so a second run the same day asks nothing and downloads
// nothing. The record of who was checked is season/headshot-checks.json.
const LEDGER = 'season/headshot-checks.json';
type Ledger = Record<string, string>;

export interface HeadshotCheck {
  season: SeasonData;
  /** True when the season data changed, so the file must be written. */
  changed: boolean;
  found: number;
  stillMissing: number;
  notes: string[];
  warnings: string[];
}

const athleteIdOf = (player: Player) => player.id.slice(`${player.teamId}-${player.sport}-`.length);

export async function checkHeadshots(options: {
  client: Client;
  cutout: CutoutFn;
  scope: Scope;
  sports: readonly (Sport & EspnSport)[];
  season: SeasonData;
  dataDir: string;
  week: string;
  manualDir: string;
}): Promise<HeadshotCheck> {
  const { client, scope, week } = options;
  let season = options.season;
  const ledger = ((await readJsonFile(path.join(options.dataDir, LEDGER))) ?? {}) as Ledger;
  const notes: string[] = [];
  const warnings: string[] = [];
  let found = 0;
  let stillMissing = 0;
  let changed = false;
  let ledgerChanged = false;

  for (const sport of options.sports) {
    const sportScope = scope.sports[sport];
    if (!sportScope || sportScope.headshots === 'none' || sportScope.rosters !== 'espn') continue;
    const label = sportScope.label;

    // Players with no cutout that nobody has checked this week. A photo of our own in the
    // manual CSV is never second-guessed.
    const gaps = Object.values(season.players).filter(
      (p) =>
        p.sport === sport &&
        p.teamId === scope.homeTeamId &&
        !p.headshot.cutout &&
        p.headshot.source !== 'manual',
    );
    const due = gaps.filter((p) => ledger[p.id] !== week);
    if (due.length === 0) {
      stillMissing += gaps.length;
      continue;
    }

    // One roster request tells us which of them ESPN now has a photo for.
    const espnId = season.teams[scope.homeTeamId]?.sourceIds[sport]?.espn;
    if (!espnId) continue;
    const endpoint = rosterUrl(sport, espnId);
    const hrefs = new Map<string, string>();
    try {
      const roster = parseOrThrow(EspnRosterResponse, await client.getJson(endpoint), endpoint);
      for (const raw of flatten(roster.athletes)) {
        const athlete = EspnAthlete.safeParse(raw);
        if (athlete.success && athlete.data.headshot?.href) {
          hrefs.set(athlete.data.id, athlete.data.headshot.href);
        }
      }
    } catch (error) {
      warnings.push(
        `${label}: the headshot check could not read the roster: ${(error as Error).message}`,
      );
      stillMissing += gaps.length;
      continue;
    }

    // Point each gap player at ESPN's photo if there is one, then run the usual picture step.
    const players = { ...season.players };
    const who: Player[] = [];
    for (const player of due) {
      const href = hrefs.get(athleteIdOf(player));
      if (!href) continue;
      const next = { ...player, headshot: { cutout: null, original: href, source: 'espn' } };
      players[player.id] = next;
      who.push(next);
    }
    let made = 0;
    if (who.length > 0) {
      const result = await processHeadshots({
        client,
        cutout: options.cutout,
        players,
        who,
        manualFiles: {},
        manualDir: options.manualDir,
        dataDir: options.dataDir,
      });
      warnings.push(...result.warnings);
      for (const player of who) {
        if (result.players[player.id]?.headshot.cutout) made++;
      }
      season = { ...season, players: result.players };
      changed = true;
    }
    for (const player of due) ledger[player.id] = week;
    ledgerChanged = true;

    found += made;
    stillMissing += gaps.length - made;
    notes.push(
      `${label}: headshot check found ${made} new, ${gaps.length - made} of ${gaps.length} players still have none`,
    );
  }

  if (changed) {
    // New photos are a change to the season data, so it gets a new version.
    const revision = Number(/-r(\d+)$/.exec(season.meta.version)?.[1] ?? 0);
    season = { ...season, meta: { ...season.meta, version: `${scope.season}-r${revision + 1}` } };
  }
  if (ledgerChanged) await writeJsonFile(path.join(options.dataDir, LEDGER), ledger);
  return { season, changed, found, stillMissing, notes, warnings };
}
