import { slotsOf } from '@extra-point/templates/src/slots.ts';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { RundownEnv } from '../rundown/env.ts';
import type { RundownItem } from '../rundown/item.ts';
import { KINDS } from '../rundown/kinds.ts';
import { pieceMenu, type Patch, type PieceEntry } from '../rundown/pieces.ts';
import { shellOf } from '../rundown/shell.ts';
import {
  judgePlayer,
  playerIdOn,
  rosterFor,
  searchPlayers,
  teamsWithPlayers,
  type RosterRow,
  type Side,
} from '../rundown/roster.ts';
import { ChevronRight, CloseIcon, SearchIcon } from './icons.tsx';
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
      {props.slots.map((rect, index) => {
        const def = known.find((s) => s.id === rect.id);
        if (!def) return null;
        return (
          <button
            type="button"
            key={`${rect.id}-${index}`}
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

/**
 * The empty shell: for an item with no picture yet, a drawing of where its pieces will go, made of
 * buttons. It sits where the picture will be, so a first-time producer sees what to fill in without
 * hunting for buttons below the screen. Only in the editor; never on air.
 */
export function ShellLayer(props: {
  item: RundownItem;
  env: RundownEnv;
  openId: string | null;
  onOpen: (slotId: string) => void;
}) {
  const parts = useMemo(() => shellOf(props.item, props.env), [props.item, props.env]);
  const known = slotsOf(props.item.template);
  return (
    <div
      class="shell"
      data-testid="fix-pieces"
      data-template={props.item.template}
      aria-label="Nothing to show yet. Click a part to fill it in."
    >
      {parts.map((part, index) => {
        const style = {
          left: `${part.x * 100}%`,
          top: `${part.y * 100}%`,
          width: `${part.w * 100}%`,
          height: `${part.h * 100}%`,
        };
        if (!part.slot) {
          return (
            <div key={index} class={`shell-part tone-${part.tone} still`} style={style}>
              <span>{part.prompt}</span>
            </div>
          );
        }
        const def = known.find((s) => s.id === part.slot);
        return (
          <button
            type="button"
            key={part.slot}
            class={`shell-part tone-${part.tone}${part.filled ? ' filled' : ''}${
              props.openId === part.slot ? ' open' : ''
            }`}
            style={style}
            data-testid={`fix-${part.slot}`}
            aria-label={def ? `Change ${def.label.toLowerCase()}` : part.prompt}
            aria-haspopup="dialog"
            aria-expanded={props.openId === part.slot}
            onClick={() => props.onOpen(part.slot!)}
          >
            <span>{part.filled ?? part.prompt}</span>
          </button>
        );
      })}
    </div>
  );
}

export interface PieceMenuProps {
  item: RundownItem;
  slotId: string;
  /** Goes up each time a piece is chosen, even the one already open. */
  opens: number;
  env: RundownEnv;
  onChange: (patch: Patch, options?: { coalesce?: boolean }) => void;
  onSwap: (side: Side) => void;
  onReview: (() => void) | null;
  /** "Copy to the next item": a copy just after this one (for a player card, the next player). */
  onCopy: () => void;
  onClose: () => void;
}

/** The mockup's piece menu: what is true of the whole graphic on top, then of the piece you clicked. */
export function PieceMenuView(props: PieceMenuProps) {
  const { item, env } = props;
  const menu = useMemo(() => pieceMenu(item, props.slotId, env), [item, props.slotId, env]);
  const root = useRef<HTMLDivElement>(null);

  // Focus goes into the menu when it opens, and Escape closes it. A piece that is typed gets the
  // cursor in its box, after what is there, so the producer can type at once.
  useEffect(() => {
    const box = root.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'textarea, input[type="text"]',
    );
    box?.setSelectionRange(box.value.length, box.value.length);
    (box ?? root.current?.querySelector<HTMLElement>('button, select'))?.focus();
  }, [props.slotId, props.opens]);
  if (!menu) return null;

  const kindLabel = KINDS[item.template]?.label ?? item.template;
  // "Season | Last game | Pick a game" is about the graphic, so it leads; the rest is about the piece.
  const isSource = (e: PieceEntry) => e.type === 'choice' && e.id.startsWith('source');
  const sources = menu.entries.filter(isSource);
  const rest = menu.entries.filter((e) => !isSource(e));

  return (
    <div
      class="fmenu"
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
      <button type="button" class="fclose" aria-label="Close menu" onClick={props.onClose}>
        <CloseIcon />
      </button>
      {sources.length > 0 && (
        <section>
          <h4>
            {kindLabel} <span>this graphic</span>
          </h4>
          {sources.map((e) => (
            <Segments key={e.id} entry={e as ChoiceEntry} onChange={props.onChange} />
          ))}
        </section>
      )}
      <section>
        <h4>
          {menu.title} <span>this piece</span>
        </h4>
        {rest.map((entry) => (
          <EntryView key={entry.id} entry={entry} props={props} />
        ))}
        {rest.length === 0 && <p class="muted">Nothing to change here.</p>}
      </section>
    </div>
  );
}

type ChoiceEntry = Extract<PieceEntry, { type: 'choice' }>;

/** Season | Last game | Pick a game: three buttons and a list, instead of a list of everything. */
function Segments(props: { entry: ChoiceEntry; onChange: PieceMenuProps['onChange'] }) {
  const { entry } = props;
  const games = entry.options.filter((o) => o.value !== 'season' && o.value !== 'last');
  const onGame = games.some((g) => g.value === entry.current);
  return (
    <div class="segments-block">
      {entry.label !== 'Stats from' && <div class="segments-label">{entry.label}</div>}
      <div class="segments" role="group" aria-label={entry.label}>
        {(['season', 'last'] as const).map((v) => (
          <button
            type="button"
            key={v}
            class={entry.current === v ? 'on' : ''}
            aria-pressed={entry.current === v}
            onClick={() => props.onChange(entry.apply(v))}
          >
            {v === 'season' ? 'Season' : 'Last game'}
          </button>
        ))}
        <label class={onGame ? 'pick on' : 'pick'}>
          <span class="sr">Pick a game</span>
          <select
            data-testid={`menu-${entry.id}`}
            value={
              onGame
                ? entry.current
                : entry.current === 'season' || entry.current === 'last'
                  ? ''
                  : entry.current
            }
            aria-label={`${entry.label}: pick a game`}
            onChange={(e) => {
              const v = (e.target as HTMLSelectElement).value;
              if (v) props.onChange(entry.apply(v));
            }}
          >
            <option value="">Pick a game</option>
            {games.map((o) => (
              <option value={o.value} key={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function EntryView({ entry, props }: { entry: PieceEntry; props: PieceMenuProps }) {
  switch (entry.type) {
    case 'swap':
      return (
        <button
          type="button"
          class="row primary"
          data-testid="menu-swap"
          onClick={() => props.onSwap(entry.side)}
        >
          <span>{entry.label}</span>
          <ChevronRight />
        </button>
      );
    case 'action':
      return (
        <button
          type="button"
          class="row"
          data-testid={`menu-${entry.id}`}
          onClick={() => props.onChange(entry.apply())}
        >
          <span>{entry.label}</span>
        </button>
      );
    case 'copy':
      return (
        <button type="button" class="row" data-testid="menu-copy" onClick={props.onCopy}>
          <span>{entry.label}</span>
          <kbd>{entry.shortcut}</kbd>
        </button>
      );
    case 'review':
      return props.onReview ? (
        <button type="button" class="row" data-testid="menu-review" onClick={props.onReview}>
          <span>{entry.label}</span>
        </button>
      ) : null;
    case 'choice':
      return (
        <label class="row field">
          <span>{entry.label}</span>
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
        <label class="row text">
          <span>{entry.label}</span>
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
  const sportLabel = env.sports[sport]?.label ?? sport;

  return (
    <div
      class="fmenu swap-panel"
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
      <button type="button" class="fclose" aria-label="Close panel" onClick={props.onClose}>
        <CloseIcon />
      </button>
      <label class="search-box">
        <SearchIcon />
        <input
          type="search"
          placeholder="Search any player"
          aria-label="Search for a player"
          data-testid="swap-search"
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
        />
      </label>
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
            <option value="">Another team</option>
            {teams.map((t) => (
              <option value={t.id} key={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p class="muted help">
        {sportLabel} · by number. Point at a name to preview it. Choose one to use it.
      </p>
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
        <span class="who">
          <span class="name">{row.name}</span>
          <span class="jersey">{row.jersey ? `#${row.jersey}` : ''}</span>
          {props.showTeam && <small class="muted"> · {row.teamName}</small>}
        </span>
        <span class="pos">{row.position ?? ''}</span>
        {props.here && <span class="flag here">Showing</span>}
        {judged.status === 'blocked' && (
          <span class="flag blocked" title={judged.reason ?? ''}>
            {judged.reason ? `Would not draw: ${judged.reason}` : 'Would not draw'}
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
