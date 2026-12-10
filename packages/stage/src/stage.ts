// The stage: a fixed 1920 by 1080 surface with three independent layers.
//   bug    corner bug, on top
//   lower  lower thirds
//   full   full-screen graphics
// Under them sits a background that belongs to no layer: it fades in when a full-screen graphic
// arrives, stays put while graphics change, and fades out after the last one has left. A graphic
// names the background it wants with data-bg (a sport id, or nothing for the flat theme color), and
// the theme says which picture that name means.
// Taking a full-screen graphic clears the lower layer. Taking a lower third leaves a full-screen
// graphic up. Motion is CSS: this code only adds and removes classes (see stage.css), so the
// browser runs it on the compositor and a template can restyle any of it.

import {
  applyRule,
  findPair,
  type PairRule,
  MOTION_PRESETS,
  finiteAnimations,
  measurePanes,
  numberPanes,
  presetClass,
  splitText,
  splitTitleWords,
  type ItemMotion,
  type LayerMotion,
  type ResolvedMotion,
} from './motion.ts';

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
  /** The template that drew it. Theme rules for a template or a back-to-back pair match on this. */
  template?: string;
  /** What the operator chose for this one item. Beats every theme rule. Missing means Auto. */
  motion?: ItemMotion;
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
  /**
   * Chooses the motion the stage plays: the presets for each layer. Null keeps the original plain
   * fade. Graphics already on air finish with the motion they came in with.
   */
  setMotion(motion: ResolvedMotion | null): void;
}

/** A graphic that never finishes its exit is cut after this long. A stuck animation cannot hold the air. */
export const EXIT_CAP_MS = 4000;
/** The same for a transition between two graphics, which runs longer. */
export const TRANSITION_CAP_MS = 7000;

/** Reads "300ms" or "0.3s" from a custom property. Returns the fallback for anything else. */
export function parseDuration(value: string, fallbackMs: number): number {
  const match = /^\s*(-?\d*\.?\d+)\s*(ms|s)\s*$/.exec(value);
  if (!match) return fallbackMs;
  const amount = Number(match[1]);
  return Math.max(0, match[2] === 's' ? amount * 1000 : amount);
}

interface Entry {
  graphic: Graphic;
  layer: LayerName;
  timer: ReturnType<typeof setTimeout> | null;
  /** The presets this graphic came in with, or null when it runs the plain fade. */
  motion: LayerMotion | null;
}

interface Transition {
  finish(): void;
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
  // Two sheets, so one background can dissolve into another instead of cutting.
  const back = doc.createElement('div');
  back.className = 'xp-back';
  const sheets = [doc.createElement('div'), doc.createElement('div')] as const;
  for (const sheet of sheets) {
    sheet.className = 'xp-back-sheet';
    sheet.dataset['bg'] = '';
    back.append(sheet);
  }
  layersEl.append(back);
  root.append(layersEl, guide);
  let backShown: string | null = null; // the name on screen, or null when the background is off
  let backSheet = 0; // which sheet is showing
  host.append(root);

  const layerEls = {} as Record<LayerName, HTMLElement>;
  const live = {} as Record<LayerName, Entry | null>;
  const leaving = new Set<Entry>();
  const transitions = { bug: null, lower: null, full: null } as Record<
    LayerName,
    Transition | null
  >;
  let motion: ResolvedMotion | null = null;
  let motionTokens: string[] = [];
  for (const name of LAYERS) {
    const el = doc.createElement('div');
    el.className = 'xp-layer';
    el.dataset['layer'] = name;
    layersEl.append(el);
    layerEls[name] = el;
    live[name] = null;
  }

  /**
   * Shows the background a full-screen graphic asked for, keeps it while graphics change, and
   * fades it out once no full-screen graphic is left (a leaving one still counts). `instant` is
   * for Panic, which cuts everything.
   */
  function syncBack(instant = false): void {
    const current = live.full;
    const holding = [...leaving].some((entry) => entry.layer === 'full');
    const wanted: string | null = current
      ? (current.graphic.element.dataset['bg'] ?? '')
      : holding
        ? backShown
        : null;
    back.classList.toggle('xp-instant', instant);
    if (wanted === backShown) return;
    if (wanted === null) {
      for (const sheet of sheets) sheet.classList.remove('xp-on');
    } else if (backShown === null) {
      backSheet = 0;
      sheets[0].dataset['bg'] = wanted;
      sheets[0].classList.add('xp-on');
    } else {
      // Another background: bring the other sheet up under the first, then let the first go.
      const next = (backSheet + 1) % 2;
      sheets[next]!.dataset['bg'] = wanted;
      sheets[next]!.classList.add('xp-on');
      sheets[backSheet]!.classList.remove('xp-on');
      backSheet = next;
    }
    backShown = wanted;
  }

  const ms = (el: HTMLElement, token: string, fallback: number) =>
    parseDuration(getComputedStyle(el).getPropertyValue(token), fallback);

  function retire(entry: Entry): void {
    if (entry.timer) clearTimeout(entry.timer);
    entry.graphic.element.remove();
    leaving.delete(entry);
    if (entry.layer === 'full') syncBack();
  }

  /** Numbers the panes, splits the title into words and measures, ready for a preset to play. */
  function prepare(el: HTMLElement, needs: readonly string[] = []): number {
    const panes = numberPanes(el);
    splitTitleWords(el);
    if (needs.some((name) => name === 'p-lines' || name === 'p-words')) splitText(el);
    measurePanes(el, STAGE_WIDTH, STAGE_HEIGHT);
    return panes.length;
  }

  /** Calls done when every finite animation on these elements has ended, or at the cap. */
  function settle(
    els: HTMLElement[],
    capMs: number,
    fallbackMs: number,
    done: () => void,
  ): ReturnType<typeof setTimeout> {
    const animations = els.flatMap(finiteAnimations);
    let called = false;
    const once = () => {
      if (called) return;
      called = true;
      clearTimeout(timer);
      done();
    };
    const timer = setTimeout(once, animations.length > 0 ? capMs : fallbackMs);
    if (animations.length > 0) {
      void Promise.allSettled(animations.map((animation) => animation.finished)).then(once);
    }
    return timer;
  }

  /**
   * The motion one graphic plays on a layer: the package, then the template's rule, then the
   * back-to-back rule (its entrance only), then what the operator chose for the item.
   */
  function effectiveMotion(
    layer: LayerName,
    graphic: Graphic,
    pair: PairRule | undefined,
  ): LayerMotion | null {
    const base = motion?.layers[layer];
    if (!motion || !base) return null;
    const names = new Set<string>(MOTION_PRESETS);
    const chosen = (name: string | undefined, kind: 'in-' | 'out-'): string[] => {
      if (!name) return [];
      if (names.has(name) && name.startsWith(kind)) return [name];
      log('warn', `Motion choice "${name}" for ${graphic.id} is not a known ${kind} preset`);
      return [];
    };
    let lm = applyRule(base, graphic.template ? motion.templates[graphic.template] : undefined);
    if (pair?.enter) lm = applyRule(lm, { enter: pair.enter });
    const item = graphic.motion;
    if (item)
      lm = applyRule(lm, { enter: chosen(item.enter, 'in-'), exit: chosen(item.exit, 'out-') });
    return lm;
  }

  const plainMs = () => Math.round(ms(root, '--dur', 700) * 0.6);

  /**
   * Plays a graphic's exit and removes it. `presets` overrides the exit it came in with (a back-to-back
   * rule can ask for a different one). `then` runs once it is gone, for a graphic that waits to arrive.
   */
  function exit(entry: Entry, presets?: readonly string[], then?: () => void): void {
    const el = entry.graphic.element;
    if (entry.timer) clearTimeout(entry.timer);
    leaving.add(entry);
    const done = () => {
      retire(entry);
      then?.();
    };
    if (!entry.motion) {
      el.classList.add('xp-out');
      entry.timer = setTimeout(done, ms(el, '--exit-ms', 300));
      return;
    }
    const names = presets ?? entry.motion.exit;
    prepare(el, names);
    el.classList.add('xp-out', ...names.map(presetClass));
    void el.offsetWidth;
    const animated = finiteAnimations(el).length > 0;
    // A graphic with no tagged parts for these presets still fades, so an exit is never a hard cut.
    if (!animated) el.classList.add('xp-plain-out');
    entry.timer = settle([el], EXIT_CAP_MS, plainMs(), done);
  }

  function finishTransition(layer: LayerName): void {
    transitions[layer]?.finish();
  }

  function clear(layer: LayerName): void {
    finishTransition(layer);
    const entry = live[layer];
    if (!entry) return;
    live[layer] = null;
    exit(entry);
  }

  /** Enter with the layer's presets. */
  function enterMotion(layer: LayerName, entry: Entry, lm: LayerMotion): void {
    const el = entry.graphic.element;
    el.classList.add('xp-graphic', 'xp-motion', 'xp-enter');
    layerEls[layer].append(el);
    prepare(el, lm.enter);
    el.classList.add('xp-in', ...lm.enter.map(presetClass));
    void el.offsetWidth;
    if (finiteAnimations(el).length === 0) el.classList.add('xp-plain-in');
  }

  /** The new graphic arrives while the old one leaves, played by one transition preset on the layer. */
  function startTransition(layer: LayerName, prev: Entry, entry: Entry, name: string): void {
    const layerEl = layerEls[layer];
    const oldEl = prev.graphic.element;
    const newEl = entry.graphic.element;
    if (prev.timer) clearTimeout(prev.timer);
    leaving.add(prev);
    newEl.classList.add('xp-graphic', 'xp-motion', 'xp-in', 'xp-gb');
    layerEl.append(newEl);
    const oldCount = prepare(oldEl, []);
    prepare(newEl, []);
    oldEl.classList.add('xp-ga');
    layerEl.style.setProperty('--go-n', String(Math.max(1, oldCount)));
    const preset = presetClass(name);
    layerEl.classList.add(preset);
    void layerEl.offsetWidth;

    const transition: Transition = {
      finish() {
        if (transitions[layer] !== transition) return;
        transitions[layer] = null;
        retire(prev);
        layerEl.classList.remove(preset);
        layerEl.style.removeProperty('--go-n');
        newEl.classList.remove('xp-gb');
      },
    };
    transitions[layer] = transition;
    const animations = [oldEl, newEl].flatMap(finiteAnimations);
    if (animations.length === 0) {
      // Nothing in these graphics answers this preset, so cut over with a fade instead of hanging.
      newEl.classList.add('xp-plain-in');
      transition.finish();
      return;
    }
    prev.timer = settle([oldEl, newEl], TRANSITION_CAP_MS, plainMs(), () => transition.finish());
  }

  return {
    root,

    take(layer, graphic, { animate = true } = {}) {
      if (layer === 'full') clear('lower');
      finishTransition(layer);
      const prev = live[layer];
      const rule =
        motion && prev
          ? findPair(motion.pairs, prev.graphic.template, graphic.template)
          : undefined;
      const lm = effectiveMotion(layer, graphic, rule);
      const entry: Entry = { graphic, layer, timer: null, motion: lm };
      const el = graphic.element;

      if (lm && animate && prev?.motion) {
        // Something chosen for this pair or this item means the first graphic leaves completely and
        // then the second arrives. Otherwise the layer's transition (the push) hands one to the other.
        const chosen =
          !!(rule?.enter || rule?.exit) || !!graphic.motion?.enter || !!prev.graphic.motion?.exit;
        if (chosen) {
          live[layer] = entry;
          if (layer === 'full') syncBack();
          const leave = prev.graphic.motion?.exit
            ? prev.motion.exit
            : (rule?.exit ?? prev.motion.exit);
          exit(prev, leave, () => {
            // A newer take, a clear or Panic while the first was leaving cancels this arrival.
            if (live[layer] === entry) enterMotion(layer, entry, lm);
          });
          return;
        }
        const transition = rule?.transition ?? lm.transition;
        if (transition) {
          live[layer] = entry;
          if (layer === 'full') syncBack();
          startTransition(layer, prev, entry, transition);
          return;
        }
      }

      clear(layer);
      live[layer] = entry;
      if (layer === 'full') syncBack(!animate);
      if (lm && animate) {
        enterMotion(layer, entry, lm);
        return;
      }
      el.classList.add('xp-graphic');
      if (lm) el.classList.add('xp-motion');
      layerEls[layer].append(el);
      if (lm) {
        prepare(el, []);
        el.classList.add('xp-in', 'xp-instant');
      } else if (animate) {
        el.classList.add('xp-enter');
        void el.offsetWidth; // commit the starting style so the transition has somewhere to start
        el.classList.add('xp-in');
      } else {
        el.classList.add('xp-in', 'xp-instant');
      }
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
      if (layer === 'full') syncBack();
      el.classList.remove('xp-update');
      void el.offsetWidth;
      el.classList.add('xp-update');
      if (entry.timer) clearTimeout(entry.timer);
      entry.timer = setTimeout(() => el.classList.remove('xp-update'), ms(el, '--update-ms', 500));
    },

    clear,

    panic() {
      for (const name of LAYERS) finishTransition(name);
      for (const name of LAYERS) {
        const entry = live[name];
        live[name] = null;
        if (entry) retire(entry);
      }
      for (const entry of [...leaving]) retire(entry);
      syncBack(true);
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

    setMotion(next) {
      motion = next;
      for (const name of motionTokens) root.style.removeProperty(name);
      motionTokens = Object.keys(next?.tokens ?? {});
      for (const [name, value] of Object.entries(next?.tokens ?? {})) {
        root.style.setProperty(name, value);
      }
      root.dataset['motion'] = next?.name ?? 'plain';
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
