import type { RundownItem } from '../rundown/item.ts';
import { ENTRANCES, EXITS, chipText, choose } from '../rundown/motion-choice.ts';
import type { Patch } from '../rundown/pieces.ts';

// The last chip in the path bar: graphic, sport, stats, player, motion. Auto means the theme picks
// how this graphic comes in and goes out. Choosing one here beats the theme for this item only.

export function MotionChip(props: { item: RundownItem; change: (patch: Patch) => void }) {
  const { item, change } = props;
  const pick = (side: 'enter' | 'exit') => (e: Event) =>
    change(choose(item, side, (e.target as HTMLSelectElement).value));
  return (
    <details class="menu motion-menu" data-testid="motion-chip">
      <summary class="crumb" aria-label={`Motion: ${chipText(item)}`}>
        <small>Motion</small>
        <span class="val" data-testid="motion-value">
          {chipText(item)}
        </span>
      </summary>
      <div class="menu-body">
        <label class="field">
          Comes in
          <select
            aria-label="Comes in"
            data-testid="motion-enter"
            value={item.motion?.enter ?? ''}
            onChange={pick('enter')}
          >
            <option value="">Auto</option>
            {ENTRANCES.map((o) => (
              <option value={o.id} key={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label class="field">
          Goes out
          <select
            aria-label="Goes out"
            data-testid="motion-exit"
            value={item.motion?.exit ?? ''}
            onChange={pick('exit')}
          >
            <option value="">Auto</option>
            {EXITS.map((o) => (
              <option value={o.id} key={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <p class="muted motion-note">
          Auto follows the theme: each graphic has its own way in and out, and some pairs, such as a
          matchup preview into a head to head, have their own.
        </p>
      </div>
    </details>
  );
}
