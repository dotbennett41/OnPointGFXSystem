import { playerGames, type Sport } from '@extra-point/schema';
import { manifests } from '@extra-point/templates/src/data.ts';
import { useMemo, useState } from 'preact/hooks';
import type { Editor } from '../rundown/editor.ts';
import type { RundownEnv } from '../rundown/env.ts';
import { homeTeamId } from '../rundown/env.ts';
import type { GameRef, PlayerRef, RundownItem } from '../rundown/item.ts';
import { KINDS, playerIdFor } from '../rundown/kinds.ts';
import type { ResolvedItem } from '../rundown/resolve.ts';

// The edit panel for the selected item: change what it is about, type its text, turn optional pieces
// off. Every control writes through the editor, so every change can be undone and is saved.

export interface ItemEditorProps {
  item: RundownItem;
  resolved: ResolvedItem;
  env: RundownEnv;
  editor: Editor;
}

const sportEntries = (env: RundownEnv) =>
  Object.entries(env.sports) as [Sport, { label: string }][];

export function ItemEditor({ item, resolved, env, editor }: ItemEditorProps) {
  const kind = KINDS[item.template];
  const manifest = manifests[item.template];
  if (!kind || !manifest) return null;
  const params = item.params;
  const setParams = (next: Record<string, unknown>) =>
    editor.update(item.id, { params: { ...params, ...next } });
  const optional = manifest.optional.filter((f) => !f.includes('.') && f !== 'headline');
  const teams = useMemo(
    () => Object.values(env.season.teams).sort((a, b) => a.school.localeCompare(b.school)),
    [env.season],
  );

  return (
    <div class="item-editor" data-testid="item-editor">
      <h3>
        {kind.label} <span class="muted">· item {item.id.slice(0, 6)}</span>
      </h3>

      {kind.needsSport && (
        <label class="row">
          Sport
          <select
            value={item.sport ?? ''}
            onChange={(e) => {
              const sport = (e.target as HTMLSelectElement).value as Sport;
              // A new sport means a different game, player and stat list: start from its defaults.
              editor.update(item.id, { sport, params: kind.defaults(env, sport) });
            }}
          >
            {sportEntries(env).map(([sport, info]) => (
              <option value={sport} key={sport}>
                {info.label}
              </option>
            ))}
          </select>
        </label>
      )}

      {'game' in params && item.sport && (
        <GamePicker
          label="Game"
          value={params['game'] as GameRef}
          sport={item.sport}
          env={env}
          onChange={(game) => setParams({ game })}
        />
      )}
      {'player' in params && item.sport && (
        <>
          <PlayerPicker
            label="Player"
            value={params['player'] as PlayerRef}
            sport={item.sport}
            env={env}
            onChange={(player) => setParams({ player })}
          />
          <SourcePicker
            value={String(params['which'] ?? 'season')}
            player={params['player'] as PlayerRef}
            env={env}
            onChange={(which) => setParams({ which })}
          />
        </>
      )}
      {'left' in params && 'right' in params && item.sport && (
        <>
          {(['left', 'right'] as const).map((side) => {
            const value = params[side] as { player: PlayerRef; which: string };
            return (
              <fieldset key={side}>
                <legend>{side === 'left' ? 'Left player' : 'Right player'}</legend>
                <PlayerPicker
                  label="Player"
                  value={value.player}
                  sport={item.sport!}
                  env={env}
                  onChange={(player) => setParams({ [side]: { ...value, player } })}
                />
                <SourcePicker
                  value={value.which}
                  player={value.player}
                  env={env}
                  onChange={(which) => setParams({ [side]: { ...value, which } })}
                />
              </fieldset>
            );
          })}
        </>
      )}
      {'category' in params && item.sport && (
        <>
          <label class="row">
            Stat
            <select
              value={String(params['category'])}
              onChange={(e) => setParams({ category: (e.target as HTMLSelectElement).value })}
            >
              {Object.entries(
                (env.sports[item.sport]?.config?.leaders ?? {}) as Record<
                  string,
                  { label: string }
                >,
              ).map(([key, def]) => (
                <option value={key} key={key}>
                  {def.label}
                </option>
              ))}
            </select>
          </label>
          <label class="row">
            Who
            <select
              value={String(params['scope'])}
              onChange={(e) => setParams({ scope: (e.target as HTMLSelectElement).value })}
            >
              <option value="team">The team</option>
              <option value="conference">The conference</option>
              <option value="national">The nation</option>
            </select>
          </label>
        </>
      )}
      {'team' in params && !('category' in params) && (
        <label class="row">
          Team
          <select
            value={String(params['team'] ?? '')}
            onChange={(e) => setParams({ team: (e.target as HTMLSelectElement).value || null })}
          >
            <option value="">{item.template === 'upcoming-schedule' ? 'Home team' : 'None'}</option>
            {teams.map((t) => (
              <option value={t.id} key={t.id}>
                {t.school}
              </option>
            ))}
          </select>
        </label>
      )}
      {'kind' in params && (
        <label class="row">
          Style
          <select
            value={String(params['kind'])}
            onChange={(e) => setParams({ kind: (e.target as HTMLSelectElement).value })}
          >
            <option value="quote">Quote</option>
            <option value="stat">Stat</option>
            <option value="note">Note</option>
          </select>
        </label>
      )}
      {'count' in params && (
        <label class="row">
          How many {item.template === 'upcoming-schedule' ? 'games' : 'rows'}
          <select
            value={params['count'] === null ? '' : String(params['count'])}
            onChange={(e) => {
              const v = (e.target as HTMLSelectElement).value;
              setParams({ count: v === '' ? null : Number(v) });
            }}
          >
            <option value="">Standard</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option value={n} key={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}

      {manifest.editable.map((field) => {
        const value = item.text[field.field] ?? '';
        const set = (text: string) =>
          editor.update(
            item.id,
            { text: { ...item.text, [field.field]: text } },
            { coalesce: true },
          );
        return (
          <label class="row" key={field.field}>
            {field.label}
            {field.maxLines > 1 ? (
              <textarea
                rows={Math.min(field.maxLines, 4)}
                value={value}
                onInput={(e) => set((e.target as HTMLTextAreaElement).value)}
              />
            ) : (
              <input
                type="text"
                value={value}
                onInput={(e) => set((e.target as HTMLInputElement).value)}
              />
            )}
            <span class={value.length > field.softMaxChars ? 'count over' : 'count'}>
              {value.length}/{field.softMaxChars}
            </span>
          </label>
        );
      })}

      {optional.length > 0 && (
        <fieldset>
          <legend>Show</legend>
          {optional.map((field) => (
            <label class="check" key={field}>
              <input
                type="checkbox"
                checked={!item.hidden.includes(field)}
                onChange={(e) => {
                  const on = (e.target as HTMLInputElement).checked;
                  editor.update(item.id, {
                    hidden: on ? item.hidden.filter((h) => h !== field) : [...item.hidden, field],
                  });
                }}
              />
              {field}
            </label>
          ))}
        </fieldset>
      )}

      {resolved.reasons.length > 0 && (
        <ul class="reasons">
          {resolved.reasons.map((r) => (
            <li class={r.level} key={r.text}>
              {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const gameLabel = (env: RundownEnv, id: string) => {
  const g = env.snapshot.games[id];
  if (!g) return id;
  const s = (t: string) => env.season.teams[t]?.school ?? t;
  return `${g.date.slice(0, 10)} · ${s(g.awayTeamId)} at ${s(g.homeTeamId)}${g.score ? ` (${g.score.away}-${g.score.home})` : ''}`;
};

function GamePicker(props: {
  label: string;
  value: GameRef;
  sport: Sport;
  env: RundownEnv;
  onChange: (value: GameRef) => void;
}) {
  const { env, sport } = props;
  const home = homeTeamId(env);
  const games = Object.values(env.snapshot.games)
    .filter((g) => g.sport === sport)
    .sort((a, b) => b.date.localeCompare(a.date));
  const current =
    'id' in props.value
      ? `id:${props.value.id}`
      : props.value.name === 'lastGame'
        ? 'last'
        : 'next';
  return (
    <label class="row">
      {props.label}
      <select
        value={current}
        onChange={(e) => {
          const v = (e.target as HTMLSelectElement).value;
          props.onChange(
            v === 'last'
              ? { name: 'lastGame', team: home, sport }
              : v === 'next'
                ? { name: 'nextGame', team: home, sport }
                : { id: v.slice(3) },
          );
        }}
      >
        <option value="last">{env.season.teams[home]?.school}’s last game (found each week)</option>
        <option value="next">{env.season.teams[home]?.school}’s next game (found each week)</option>
        {games.map((g) => (
          <option value={`id:${g.id}`} key={g.id}>
            {gameLabel(env, g.id)}
          </option>
        ))}
      </select>
    </label>
  );
}

function PlayerPicker(props: {
  label: string;
  value: PlayerRef;
  sport: Sport;
  env: RundownEnv;
  onChange: (value: PlayerRef) => void;
}) {
  const { env, sport } = props;
  const [query, setQuery] = useState('');
  const home = homeTeamId(env);
  const firstCategory = Object.keys(
    (env.sports[sport]?.config?.leaders ?? {}) as Record<string, unknown>,
  )[0];
  const name = (() => {
    try {
      const id = playerIdFor(props.value, env);
      return (env.season.players[id] ?? env.snapshot.guestPlayers[id])?.displayName ?? id;
    } catch {
      return '(none this week)';
    }
  })();
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches =
    words.length === 0
      ? []
      : [...Object.values(env.season.players), ...Object.values(env.snapshot.guestPlayers)]
          .filter(
            (p) =>
              p.sport === sport &&
              words.every((w) =>
                `${p.displayName} ${env.season.teams[p.teamId]?.school ?? ''}`
                  .toLowerCase()
                  .includes(w),
              ),
          )
          .slice(0, 8);
  return (
    <div class="row player-picker">
      <span>
        {props.label}: <strong>{name}</strong>{' '}
        {'name' in props.value && <span class="muted">(found each week)</span>}
      </span>
      <input
        type="search"
        placeholder="Search for a player"
        value={query}
        aria-label={`${props.label} search`}
        onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      {firstCategory && (
        <button
          type="button"
          onClick={() =>
            props.onChange({ name: 'topPlayer', team: home, sport, category: firstCategory })
          }
        >
          {env.season.teams[home]?.school}’s leader
        </button>
      )}
      <ul class="hits">
        {matches.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              class="link"
              onClick={() => {
                props.onChange({ id: p.id });
                setQuery('');
              }}
            >
              {p.displayName}
            </button>{' '}
            <span class="muted">{env.season.teams[p.teamId]?.school}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SourcePicker(props: {
  value: string;
  player: PlayerRef;
  env: RundownEnv;
  onChange: (value: string) => void;
}) {
  const { env } = props;
  let games: { id: string; label: string }[] = [];
  try {
    const id = playerIdFor(props.player, env);
    games = playerGames({ season: env.season, snapshot: env.snapshot }, id).map((g) => ({
      id: g.game.id,
      label: gameLabel(env, g.game.id),
    }));
  } catch {
    // No player yet: only the season is offered.
  }
  return (
    <label class="row">
      Stats from
      <select
        value={props.value}
        onChange={(e) => props.onChange((e.target as HTMLSelectElement).value)}
      >
        <option value="season">The season</option>
        <option value="last">Most recent game</option>
        {games.map((g) => (
          <option value={g.id} key={g.id}>
            {g.label}
          </option>
        ))}
      </select>
    </label>
  );
}
