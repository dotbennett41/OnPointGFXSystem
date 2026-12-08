import { slotsOf } from '@extra-point/templates/src/slots.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RundownEnv } from '../rundown/env.ts';
import type { RundownItem } from '../rundown/item.ts';
import { pieceMenu, type Patch, type PieceEntry } from '../rundown/pieces.ts';
import {
  judgePlayer,
  playerIdOn,
  rosterFor,
  searchPlayers,
  teamsWithPlayers,
  type RosterRow,
  type Side,
} from '../rundown/roster.ts';
import type { SlotRect } from './thumb.tsx';

// Pointing at the graphic. The output page reports where each piece is; this draws a button over
// each one. Click, tap, right-click, or Tab to it and press Enter: all open the same menu. The
// picture itself never takes a click, so the Live keys keep working. Nothing here needs a mouse.

/** Buttons laid over the big picture, one per piece the template says can be changed. */
export function SlotLayer(props: {
  item: RundownItem;
  slots: SlotRect[];
  openId: string | null;
  onOpen: (slotId: string) => void;
}) {
  const known = slotsOf(props.item.template);
  return (
    <div class="slot-layer" data-testid="slot-layer">
      {props.slots.map((rect) => {
        const def = known.find((s) => s.id === rect.id);
        if (!def) return null;
        return (
          <button
            type="button"
            key={rect.id}
            class={`slot-hit${props.openId === rect.id ? ' open' : ''}`}
            data-testid={`slot-${rect.id}`}
            aria-label={`Change ${def.label.toLowerCase()}`}
            aria-haspopup="dialog"
            aria-expanded={props.openId === rect.id}
            style={{
              left: `${rect.x * 100}%`,
              top: `${rect.y * 100}%`,
              width: `${rect.w * 100}%`,
              height: `${rect.h * 100}%`,
            }}
            onClick={() => props.onOpen(rect.id)}
            onContextMenu={(e) => {
              e.preventDefault();
              props.onOpen(rect.id);
            }}
          >
            <span class="slot-tag">{def.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface PieceMenuProps {
  item: RundownItem;
  slotId: string;
  env: RundownEnv;
  onChange: (patch: Patch, options?: { coalesce?: boolean }) => void;
  onSwap: (side: Side) => void;
  onReview: (() => void) | null;
  onClose: () => void;
}

export function PieceMenuView(props: PieceMenuProps) {
  const { item, env } = props;
  const menu = useMemo(() => pieceMenu(item, props.slotId, env), [item, props.slotId, env]);
  const root = useRef<HTMLDivElement>(null);

  // Focus goes into the menu when it opens, and Escape closes it.
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('button, select, input, textarea')?.focus();
  }, [props.slotId]);
  if (!menu) return null;

  return (
    <div
      class="popover piece-menu"
      role="dialog"
      aria-label={`Change ${menu.title.toLowerCase()}`}
      data-testid="piece-menu"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div class="popover-head">
        <strong>{menu.title}</strong>
        <button type="button" class="close" aria-label="Close menu" onClick={props.onClose}>
          Done
        </button>
      </div>
      {menu.entries.map((entry) => (
        <EntryView key={entry.id} entry={entry} props={props} />
      ))}
      {menu.entries.length === 0 && <p class="muted">Nothing to change here.</p>}
    </div>
  );
}

function EntryView({ entry, props }: { entry: PieceEntry; props: PieceMenuProps }) {
  switch (entry.type) {
    case 'swap':
      return (
        <button
          type="button"
          class="entry primary"
          data-testid="menu-swap"
          onClick={() => props.onSwap(entry.side)}
        >
          {entry.label}
        </button>
      );
    case 'action':
      return (
        <button
          type="button"
          class="entry"
          data-testid={`menu-${entry.id}`}
          onClick={() => props.onChange(entry.apply())}
        >
          {entry.label}
        </button>
      );
    case 'review':
      return props.onReview ? (
        <button type="button" class="entry" data-testid="menu-review" onClick={props.onReview}>
          {entry.label}
        </button>
      ) : null;
    case 'choice':
      return (
        <label class="entry field">
          {entry.label}
          <select
            data-testid={`menu-${entry.id}`}
            value={entry.current}
            onChange={(e) => props.onChange(entry.apply((e.target as HTMLSelectElement).value))}
          >
            {entry.options.map((o) => (
              <option value={o.value} key={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      );
    case 'text':
      return (
        <label class="entry field">
          {entry.label}
          {entry.multiline ? (
            <textarea
              rows={3}
              data-testid={`menu-${entry.id}`}
              value={entry.value}
              onInput={(e) =>
                props.onChange(entry.apply((e.target as HTMLTextAreaElement).value), {
                  coalesce: true,
                })
              }
            />
          ) : (
            <input
              type="text"
              data-testid={`menu-${entry.id}`}
              value={entry.value}
              onInput={(e) =>
                props.onChange(entry.apply((e.target as HTMLInputElement).value), {
                  coalesce: true,
                })
              }
            />
          )}
          <span class={entry.value.length > entry.softMax ? 'count over' : 'count'}>
            {entry.value.length}/{entry.softMax}
          </span>
        </label>
      );
  }
}

export interface SwapPanelProps {
  item: RundownItem;
  side: Side;
  env: RundownEnv;
  /** Choosing: commits the person. */
  onPick: (playerId: string) => void;
  /** Pointing at a name: the big picture shows them, nothing is saved. Null when the pointer leaves. */
  onPreview: (playerId: string | null) => void;
  onClose: () => void;
}

const SIDE_TEXT = { left: 'left player', right: 'right player' } as const;

/** Pick another player: search anyone, or pick a team and choose from its roster. */
export function SwapPanel(props: SwapPanelProps) {
  const { item, side, env } = props;
  const sport = item.sport!;
  const current = playerIdOn(item, side, env);
  const teams = useMemo(() => teamsWithPlayers(env, sport), [env, sport]);
  const startTeam = useMemo(() => {
    const own = current
      ? teams.find((t) => rosterFor(env, t.id, sport).some((r) => r.id === current))
      : null;
    return own?.id ?? teams[0]?.id ?? '';
  }, []);
  const [team, setTeam] = useState(startTeam);
  const [query, setQuery] = useState('');
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.querySelector<HTMLElement>('input')?.focus();
    return () => props.onPreview(null);
  }, []);

  const rows = query.trim() ? searchPlayers(env, sport, query, 12) : rosterFor(env, team, sport);
  // What each person would do to the graphic, worked out before anything is picked.
  const judged = useMemo(
    () => new Map(rows.map((r) => [r.id, judgePlayer(item, side, r.id, env)])),
    [item, side, env, team, query],
  );
  const teamLabel = teams.find((t) => t.id === team)?.label ?? 'Pick a team';

  return (
    <div
      class="popover swap-panel"
      role="dialog"
      aria-label={`Swap the ${side ? SIDE_TEXT[side] : 'player'}`}
      data-testid="swap-panel"
      ref={root}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          props.onClose();
        }
      }}
    >
      <div class="popover-head">
        <strong>Swap the {side ? SIDE_TEXT[side] : 'player'}</strong>
        <button type="button" class="close" aria-label="Close panel" onClick={props.onClose}>
          Done
        </button>
      </div>
      <input
        type="search"
        placeholder="Search any player or team"
        aria-label="Search for a player"
        data-testid="swap-search"
        value={query}
        onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      <div class="team-chip-row">
        <span class="chip" data-testid="swap-team">
          {query.trim() ? 'Search results' : teamLabel}
        </span>
        <label class="chip-select">
          <span class="sr">Another team</span>
          <select
            aria-label="Another team"
            data-testid="swap-another-team"
            value=""
            onChange={(e) => {
              const next = (e.target as HTMLSelectElement).value;
              if (next) {
                setTeam(next);
                setQuery('');
              }
            }}
          >
            <option value="">Another team…</option>
            {teams.map((t) => (
              <option value={t.id} key={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul class="roster" data-testid="roster">
        {rows.map((r) => (
          <RosterButton
            key={r.id}
            row={r}
            here={r.id === current}
            judged={judged.get(r.id)!}
            showTeam={query.trim() !== ''}
            onPick={props.onPick}
            onPreview={props.onPreview}
          />
        ))}
        {rows.length === 0 && <li class="muted">No players found.</li>}
      </ul>
      <p class="muted hint">Point at a name to see it on the graphic. Choose one to use it.</p>
    </div>
  );
}

function RosterButton(props: {
  row: RosterRow;
  here: boolean;
  judged: { status: 'ready' | 'warning' | 'blocked'; reason: string | null };
  showTeam: boolean;
  onPick: (id: string) => void;
  onPreview: (id: string | null) => void;
}) {
  const { row, judged } = props;
  return (
    <li>
      <button
        type="button"
        class={`roster-row ${judged.status}${props.here ? ' here' : ''}`}
        data-testid={`swap-${row.id}`}
        onClick={() => props.onPick(row.id)}
        onMouseEnter={() => props.onPreview(row.id)}
        onMouseLeave={() => props.onPreview(null)}
        onFocus={() => props.onPreview(row.id)}
        onBlur={() => props.onPreview(null)}
      >
        <span class="jersey">{row.jersey ? `#${row.jersey}` : ''}</span>
        <span class="pos">{row.position ?? ''}</span>
        <span class="name">
          {row.name}
          {props.showTeam && <small class="muted"> · {row.teamName}</small>}
        </span>
        {props.here && <span class="flag here">On the graphic</span>}
        {judged.status === 'blocked' && (
          <span class="flag blocked" title={judged.reason ?? ''}>
            Would not draw: {judged.reason}
          </span>
        )}
        {judged.status === 'warning' && (
          <span class="flag warning" title={judged.reason ?? ''}>
            {judged.reason}
          </span>
        )}
      </button>
    </li>
  );
}
