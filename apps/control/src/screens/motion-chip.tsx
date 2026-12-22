import type { LayerName } from '@extra-point/messaging';
import type { RundownItem } from '../rundown/item.ts';
import { chipText, choicesFor, choose, type AutoText } from '../rundown/motion-choice.ts';
import type { Patch } from '../rundown/pieces.ts';

// The last chip in the path bar: graphic, sport, stats, player, motion. Auto means the theme picks
// how this graphic comes in and goes out, and the list says what that is here. Choosing one beats
// the theme for this item only. Play runs it on the big picture; the menu steps aside meanwhile.

export function MotionChip(props: {
  item: RundownItem;
  layer: LayerName;
  auto: AutoText | null;
  playing: boolean;
  /** Null when there is no picture to play. */
  onPlay: (() => void) | null;
  change: (patch: Patch) => void;
}) {
  const { item, layer, auto, playing, onPlay, change } = props;
  const choices = choicesFor(layer);
  const value = chipText(item, layer);
  const side = (id: 'enter' | 'exit', label: string) => (
    <label class="field">
      {label}
      <select
        aria-label={label}
        data-testid={`motion-${id}`}
        value={choices[id].some((c) => c.id === item.motion?.[id]) ? item.motion![id] : ''}
        onChange={(e) => change(choose(item, id, (e.target as HTMLSelectElement).value))}
      >
        <option value="">{auto ? `Auto: ${auto[id]}` : 'Auto'}</option>
        {choices[id].map((o) => (
          <option value={o.id} key={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <details class={`menu motion-menu${playing ? ' playing' : ''}`} data-testid="motion-chip">
      <summary class="crumb" aria-label={`Motion: ${value}`}>
        <small>Motion</small>
        <span class="val" data-testid="motion-value">
          {value}
        </span>
      </summary>
      <div class="menu-body">
        {side('enter', 'Comes in')}
        {side('exit', 'Goes out')}
        {auto && auto.notes.length > 0 && (
          <div class="motion-notes" data-testid="motion-notes">
            {auto.notes.map((note) => (
              <p class="motion-note" key={note}>
                {note}
              </p>
            ))}
          </div>
        )}
        <button
          type="button"
          class="primary motion-play"
          data-testid="motion-play"
          disabled={!onPlay || playing}
          onClick={() => onPlay?.()}
        >
          {playing ? 'Playing' : 'Play'}
        </button>
        {!onPlay && <p class="muted motion-note">Finish this graphic to play its motion.</p>}
      </div>
    </details>
  );
}
