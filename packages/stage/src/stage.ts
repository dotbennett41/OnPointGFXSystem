// The stage: a fixed 1920 by 1080 surface with three independent layers.
//   bug    corner bug, on top
//   lower  lower thirds
//   full   full-screen graphics
// Taking a full-screen graphic clears the lower layer. Taking a lower third leaves a full-screen
// graphic up. Motion is CSS: this code only adds and removes classes (see stage.css), so the
// browser runs it on the compositor and a template can restyle any of it.

export const STAGE_WIDTH = 1920;
export const STAGE_HEIGHT = 1080;

export const LAYERS = ['bug', 'lower', 'full'] as const;
export type LayerName = (typeof LAYERS)[number];

/** transparent for OBS, green for the chroma-key fallback, key for a luma keyer. */
export type OutputMode = 'transparent' | 'green' | 'key';

export interface Graphic {
  /** Identifies what is on air, for state requests and logs. */
  id: string;
  /** The template's root element. The stage adds classes to it and removes it when done. */
  element: HTMLElement;
}

export interface StageOptions {
  mode?: OutputMode;
  doc?: Document;
  /** Where problems go. Nothing is ever shown on screen. */
  onLog?: (level: 'info' | 'warn' | 'error', message: string) => void;
}

export type LayerState = Record<LayerName, string | null>;

export interface Stage {
  readonly root: HTMLElement;
  /** Put a graphic on a layer. A graphic already there exits as the new one enters. */
  take(layer: LayerName, graphic: Graphic, options?: { animate?: boolean }): void;
  /**
   * Change what is on a layer without cutting. `change` edits the element in place and the stage
   * plays the update transition. Does nothing, and logs, if the layer is empty or holds another id.
   */
  update(layer: LayerName, id: string, change: (element: HTMLElement) => void): void;
  /** Exit a layer with its exit transition. */
  clear(layer: LayerName): void;
  /** Cut every layer off at once, with no transition. */
  panic(): void;
  /** What is on air now. */
  state(): LayerState;
  setMode(mode: OutputMode): void;
  /** The title-safe guide. For previews only: never turn it on in the program output. */
  setSafeGuide(on: boolean): void;
  /** Title-safe margin as a fraction of the stage on each side. Sets --safe-x and --safe-y. */
  setSafeMargin(fraction: number): void;
}

/** Reads "300ms" or "0.3s" from a custom property. Returns the fallback for anything else. */
export function parseDuration(value: string, fallbackMs: number): number {
  const match = /^\s*(-?\d*\.?\d+)\s*(ms|s)\s*$/.exec(value);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  return Math.max(0, match[2] === 's' ? amount * 1000 : amount);
}

interface Entry {
  graphic: Graphic;
  timer: ReturnType<typeof setTimeout> | null;
}

export function createStage(host: HTMLElement, options: StageOptions = {}): Stage {
  const doc = options.doc ?? host.ownerDocument;
  const log = options.onLog ?? (() => {});

  const root = doc.createElement('div');
  root.className = 'xp-stage';
  root.dataset['mode'] = options.mode ?? 'transparent';
  const layersEl = doc.createElement('div');
  layersEl.className = 'xp-layers';
  const guide = doc.createElement('div');
  guide.className = 'xp-safe-guide';
  guide.hidden = true;
  root.append(layersEl, guide);
  host.append(root);

  const layerEls = {} as Record<LayerName, HTMLElement>;
  const live = {} as Record<LayerName, Entry | null>;
  const leaving = new Set<Entry>();
  for (const name of LAYERS) {
    const el = doc.createElement('div');
    el.className = 'xp-layer';
    el.dataset['layer'] = name;
    layersEl.append(el);
    layerEls[name] = el;
    live[name] = null;
  }

  const ms = (el: HTMLElement, token: string, fallback: number) =>
    parseDuration(getComputedStyle(el).getPropertyValue(token), fallback);

  function retire(entry: Entry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.graphic.element.remove();
    leaving.delete(entry);
  }

  function exit(entry: Entry): void {
    const el = entry.graphic.element;
    if (entry.timer) clearTimeout(entry.timer);
    el.classList.add('xp-out');
    leaving.add(entry);
    entry.timer = setTimeout(() => retire(entry), ms(el, '--exit-ms', 300));
  }

  function clear(layer: LayerName): void {
    const entry = live[layer];
    if (!entry) return;
    live[layer] = null;
    exit(entry);
  }

  return {
    root,

    take(layer, graphic, { animate = true } = {}) {
      if (layer === 'full') clear('lower');
      clear(layer);
      const el = graphic.element;
      el.classList.add('xp-graphic');
      layerEls[layer].append(el);
      if (animate) {
        el.classList.add('xp-enter');
        void el.offsetWidth; // commit the starting style so the transition has somewhere to start
        el.classList.add('xp-in');
      } else {
        el.classList.add('xp-in', 'xp-instant');
      }
      live[layer] = { graphic, timer: null };
    },

    update(layer, id, change) {
      const entry = live[layer];
      if (!entry || entry.graphic.id !== id) {
        log(
          'warn',
          `Update for ${id} ignored: ${layer} layer holds ${entry?.graphic.id ?? 'nothing'}`,
        );
        return;
      }
      const el = entry.graphic.element;
      try {
        change(el);
      } catch (error) {
        // A failed update leaves the old graphic exactly as it was on air.
        log('error', `Update for ${id} failed: ${(error as Error).message}`);
        return;
      }
      el.classList.remove('xp-update');
      void el.offsetWidth;
      el.classList.add('xp-update');
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => el.classList.remove('xp-update'), ms(el, '--update-ms', 500));
    },

    clear,

    panic() {
      for (const name of LAYERS) {
        const entry = live[name];
        live[name] = null;
        if (entry) retire(entry);
      }
      for (const entry of [...leaving]) retire(entry);
    },

    state() {
      return {
        bug: live.bug?.graphic.id ?? null,
        lower: live.lower?.graphic.id ?? null,
        full: live.full?.graphic.id ?? null,
      };
    },

    setMode(mode) {
      root.dataset['mode'] = mode;
    },

    setSafeGuide(on) {
      guide.hidden = !on;
    },

    setSafeMargin(fraction) {
      const clamped = Math.min(Math.max(fraction, 0), 0.2);
      root.style.setProperty('--safe-x', `${Math.round(STAGE_WIDTH * clamped)}px`);
      root.style.setProperty('--safe-y', `${Math.round(STAGE_HEIGHT * clamped)}px`);
    },
  };
}

/**
 * Scales the stage to fit a preview box, keeping 1920 by 1080 layout. The box is sized to the
 * scaled stage so it takes the right space on the page. Output pages do not use this.
 */
export function fitStageToWidth(stage: Stage, box: HTMLElement, width: number): void {
  const scale = width / STAGE_WIDTH;
  box.style.width = `${width}px`;
  box.style.height = `${Math.round(STAGE_HEIGHT * scale)}px`;
  box.style.overflow = 'hidden';
  stage.root.style.transformOrigin = 'top left';
  stage.root.style.transform = `scale(${scale})`;
}
