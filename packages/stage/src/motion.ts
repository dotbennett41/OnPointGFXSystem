import { z } from 'zod';

// Motion, by name. A theme says which presets a layer uses ("in-open", "out-close", "tr-push-up")
// and the stage adds them to the graphic as classes. The presets themselves are plain CSS in
// motion.css. This file holds the names, the four starter packages, and the small helpers that
// get a graphic ready: numbering its panes, measuring them and splitting text where a preset
// needs words. Nothing here draws anything.

/** Every preset the stage has CSS for. A name outside this list in a theme is ignored and logged. */
export const MOTION_PRESETS = [
  // entrances: whole graphic
  'in-fade',
  'in-sweep',
  'in-scale-pop',
  'in-wipe-right',
  'in-wipe-up',
  // entrances: pane by pane
  'in-cascade',
  'in-blinds',
  'in-pane-open',
  'in-pane-pop',
  'in-zoom-settle',
  'in-slide-up',
  'in-drop',
  'in-slide-left',
  'in-slide-right',
  'in-open',
  // exits
  'out-fade',
  'out-sink',
  'out-cascade',
  'out-collapse',
  'out-blinds',
  'out-slide-down',
  'out-slide-up',
  'out-wipe-right',
  'out-wipe-left',
  'out-slide-left',
  'out-slide-right',
  'out-close',
  // parts
  'p-title-words',
  'p-title-slide',
  'p-title-track',
  'p-rule-draw',
  'p-rule-center',
  'p-tab-drop',
  'p-pill-pop',
  'p-rows-stagger',
  'p-wm-zoom',
  'p-wm-drift',
  'p-win-grow',
  'p-score-punch',
  'p-score-roll',
  'p-lines',
  'p-words',
  'p-mark',
  // between two graphics on one layer
  'tr-cut',
  'tr-crossfade',
  'tr-wipe-over',
  'tr-push-left',
  'tr-push-up',
  // lower thirds and the corner bug
  'lt-wipe',
  'lt-wipe-out',
  'lt-slide',
  'lt-slide-out',
  'lt-rise',
  'lt-rise-out',
  'lt-stack',
  'lt-stack-out',
  'bug-expand',
  'bug-expand-out',
  'bug-corner',
  'bug-corner-out',
  'bug-fade',
  'bug-fade-out',
] as const;
export type MotionPreset = (typeof MOTION_PRESETS)[number];

export const LayerMotion = z.object({
  /** Presets that play when a graphic comes on air. Empty means a plain fade. */
  enter: z.array(z.string()).default([]),
  /** Presets that play when it leaves. Empty means a plain fade. */
  exit: z.array(z.string()).default([]),
  /** Played when a graphic is taken over another on the same layer. Empty means exit, then enter. */
  transition: z.string().optional(),
});
export type LayerMotion = z.infer<typeof LayerMotion>;

export const MotionPackage = z.object({
  label: z.string().optional(),
  /** Theme tokens this package sets on the stage: --dur, --stagger, --gap, --wm-opacity. */
  tokens: z.record(z.string(), z.string()).default({}),
  full: LayerMotion,
  lower: LayerMotion,
  bug: LayerMotion,
});
export type MotionPackage = z.infer<typeof MotionPackage>;

/**
 * A change to the package's motion for one template, or for one back-to-back pair. `enter` names
 * the entrance: an `in-*` preset in it replaces the package's `in-*` presets, and any `p-*` parts
 * in it are added. `exit` replaces the package's exit.
 */
export const MotionRule = z.object({
  enter: z.array(z.string()).optional(),
  exit: z.array(z.string()).optional(),
});
export type MotionRule = z.infer<typeof MotionRule>;

/**
 * A rule for one graphic taken straight after another on the same layer. With `exit` or `enter`
 * the first graphic leaves completely and then the second arrives (sequential). With only
 * `transition` the two are handed to that transition preset. `*` matches any template.
 */
export const PairRule = MotionRule.extend({
  from: z.string().min(1),
  to: z.string().min(1),
  transition: z.string().optional(),
});
export type PairRule = z.infer<typeof PairRule>;

/** The motion section of theme.json: which package, and any packages the theme defines itself. */
export const MotionConfig = z.object({
  /** "plain" keeps the stage's original fade. The built-in packages are listed in BUILT_IN_PACKAGES. */
  package: z.string().default('plain'),
  packages: z.record(z.string(), MotionPackage).default({}),
  /** What each template does instead of the package's default. Keyed by template id. */
  templates: z.record(z.string(), MotionRule).default({}),
  /** What a back-to-back pair does instead of the package's transition. First match wins. */
  pairs: z.array(PairRule).default([]),
});
export type MotionConfig = z.infer<typeof MotionConfig>;

/**
 * A choice made on one rundown item, which beats every rule. Each is one preset name from
 * ENTRANCES or EXITS. Missing means Auto.
 */
export interface ItemMotion {
  enter?: string;
  exit?: string;
}

/** The whole-graphic entrances an operator can choose for one item, with the names shown to them. */
export const ENTRANCES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'in-open', label: 'Open from the middle' },
  { id: 'in-fade', label: 'Fade' },
  { id: 'in-slide-up', label: 'Rise, pane by pane' },
  { id: 'in-drop', label: 'Drop, pane by pane' },
  { id: 'in-slide-left', label: 'Slide in from the left' },
  { id: 'in-slide-right', label: 'Slide in from the right' },
  { id: 'in-zoom-settle', label: 'Zoom and settle' },
  { id: 'in-scale-pop', label: 'Pop and grow' },
  { id: 'in-wipe-right', label: 'Wipe to the right' },
  { id: 'in-wipe-up', label: 'Wipe up' },
  { id: 'in-cascade', label: 'Cascade' },
  { id: 'in-blinds', label: 'Blinds' },
  { id: 'in-pane-pop', label: 'Pop, pane by pane' },
  { id: 'in-pane-open', label: 'Panes open' },
  { id: 'in-sweep', label: 'Light sweep' },
];

/** The same for how a graphic leaves. */
export const EXITS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'out-close', label: 'Close to the middle' },
  { id: 'out-fade', label: 'Fade' },
  { id: 'out-slide-down', label: 'Drop off, pane by pane' },
  { id: 'out-slide-up', label: 'Rise off, pane by pane' },
  { id: 'out-slide-left', label: 'Slide out to the left' },
  { id: 'out-slide-right', label: 'Slide out to the right' },
  { id: 'out-wipe-right', label: 'Wipe to the right' },
  { id: 'out-wipe-left', label: 'Wipe to the left' },
  { id: 'out-cascade', label: 'Cascade' },
  { id: 'out-collapse', label: 'Collapse' },
  { id: 'out-blinds', label: 'Blinds' },
  { id: 'out-sink', label: 'Sink' },
];

/** Lower thirds are one bar, not panes, so they have their own moves. Each has a matching exit. */
export const LOWER_ENTRANCES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'lt-stack', label: 'Block, then bar' },
  { id: 'lt-wipe', label: 'Wipe and rise' },
  { id: 'lt-slide', label: 'Slide' },
  { id: 'lt-rise', label: 'Rise' },
];
export const LOWER_EXITS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'lt-stack-out', label: 'Bar, then block' },
  { id: 'lt-wipe-out', label: 'Wipe away' },
  { id: 'lt-slide-out', label: 'Slide off' },
  { id: 'lt-rise-out', label: 'Drop off' },
];

/** The moves that hand one graphic straight to the next. A theme picks these, not an operator. */
export const TRANSITIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'tr-push-up', label: 'Push up' },
  { id: 'tr-push-left', label: 'Push left' },
  { id: 'tr-crossfade', label: 'Crossfade' },
  { id: 'tr-wipe-over', label: 'Wipe over' },
  { id: 'tr-cut', label: 'Cut' },
];

/** What an operator can choose for an item on this layer. */
export const choicesFor = (layer: 'bug' | 'lower' | 'full') =>
  layer === 'lower'
    ? { enter: LOWER_ENTRANCES, exit: LOWER_EXITS }
    : { enter: ENTRANCES, exit: EXITS };

const layer = (enter: string[], exit: string[], transition?: string): LayerMotion => ({
  enter,
  exit,
  ...(transition ? { transition } : {}),
});

/** The four starter packages approved in review. Themes pick one by name or define their own. */
export const BUILT_IN_PACKAGES: Readonly<Record<string, MotionPackage>> = {
  clean: {
    label: 'Clean',
    tokens: { '--dur': '600ms' },
    full: layer(['in-fade', 'p-title-words'], ['out-fade'], 'tr-crossfade'),
    lower: layer(['lt-rise'], ['lt-rise-out']),
    bug: layer(['bug-fade'], ['bug-fade-out']),
  },
  broadcast: {
    label: 'Broadcast',
    tokens: {},
    full: layer(
      ['in-cascade', 'p-title-slide', 'p-wm-zoom', 'p-win-grow'],
      ['out-cascade'],
      'tr-push-left',
    ),
    lower: layer(['lt-wipe'], ['lt-wipe-out']),
    bug: layer(['bug-expand'], ['bug-expand-out']),
  },
  punchy: {
    label: 'Punchy',
    tokens: { '--dur': '450ms', '--stagger': '60ms' },
    full: layer(
      ['in-pane-pop', 'p-title-slide', 'p-score-punch'],
      ['out-collapse'],
      'tr-wipe-over',
    ),
    lower: layer(['lt-slide'], ['lt-slide-out']),
    bug: layer(['bug-corner'], ['bug-corner-out']),
  },
  'tech-wipe': {
    label: 'Tech wipe',
    tokens: {},
    full: layer(
      ['in-open', 'p-title-track', 'p-rule-center', 'p-wm-zoom', 'p-win-grow', 'p-score-roll'],
      ['out-close'],
      'tr-push-up',
    ),
    lower: layer(['lt-stack'], ['lt-stack-out']),
    bug: layer(['bug-expand'], ['bug-expand-out']),
  },
};

export interface ResolvedMotion {
  name: string;
  tokens: Readonly<Record<string, string>>;
  layers: Readonly<Record<'bug' | 'lower' | 'full', LayerMotion>>;
  /** Per-template changes, with unknown preset names already dropped. */
  templates: Readonly<Record<string, MotionRule>>;
  /** Back-to-back rules, in the order the theme listed them. */
  pairs: readonly PairRule[];
}

const isEntrance = (name: string) => name.startsWith('in-') || name.startsWith('lt-');

/**
 * What a layer's motion becomes under a rule. An `in-*` or `lt-*` preset in the rule's `enter`
 * replaces the package's own entrance, and its `p-*` parts are added to the package's. A rule with no `in-*`
 * leaves the package's entrance alone. A rule's `exit` replaces the package's exit.
 */
export function applyRule(base: LayerMotion, rule: MotionRule | undefined): LayerMotion {
  if (!rule) return base;
  let enter = base.enter;
  if (rule.enter && rule.enter.length > 0) {
    const shapes = rule.enter.some(isEntrance);
    enter = [
      ...new Set([...(shapes ? enter.filter((n) => !isEntrance(n)) : enter), ...rule.enter]),
    ];
  }
  const exit = rule.exit && rule.exit.length > 0 ? rule.exit : base.exit;
  return { ...base, enter, exit };
}

/** The first pair rule that fits "from" then "to". Matching is on template ids; `*` matches any. */
export function findPair(
  pairs: readonly PairRule[],
  from: string | undefined,
  to: string | undefined,
): PairRule | undefined {
  if (!from || !to) return undefined;
  return pairs.find((p) => (p.from === '*' || p.from === from) && (p.to === '*' || p.to === to));
}

/** What the rules need to know about a graphic. */
export interface MotionSubject {
  template?: string | undefined;
  motion?: ItemMotion | undefined;
}

/**
 * The motion one graphic plays on a layer: the package, then the template's rule, then the
 * back-to-back rule (its entrance only), then what the operator chose for the item. Null when the
 * theme has no motion. The stage plays this and the control app describes it, so they cannot differ.
 */
export function motionFor(
  motion: ResolvedMotion | null,
  layer: 'bug' | 'lower' | 'full',
  subject: MotionSubject,
  pair?: PairRule,
  onUnknown: (name: string) => void = () => {},
): LayerMotion | null {
  if (!motion) return null;
  const choices = choicesFor(layer);
  const chosen = (name: string | undefined, side: 'enter' | 'exit'): string[] => {
    if (!name) return [];
    if (choices[side].some((choice) => choice.id === name)) return [name];
    onUnknown(name);
    return [];
  };
  let result = applyRule(
    motion.layers[layer],
    subject.template ? motion.templates[subject.template] : undefined,
  );
  if (pair?.enter) result = applyRule(result, { enter: pair.enter });
  if (subject.motion)
    result = applyRule(result, {
      enter: chosen(subject.motion.enter, 'enter'),
      exit: chosen(subject.motion.exit, 'exit'),
    });
  return result;
}

/**
 * How one graphic gives way to another on the same layer. `sequence`: the first leaves completely
 * and then the second arrives, because the pair or either item asked for a move. `transition`: one
 * preset plays both at once. `overlap`: neither, so the first leaves while the second arrives.
 */
export type Handoff =
  | { kind: 'sequence'; exit: readonly string[]; enter: readonly string[] }
  | { kind: 'transition'; name: string }
  | { kind: 'overlap'; exit: readonly string[]; enter: readonly string[] };

export function handoff(
  motion: ResolvedMotion,
  layer: 'bug' | 'lower' | 'full',
  from: MotionSubject,
  to: MotionSubject,
): Handoff {
  const rule = findPair(motion.pairs, from.template, to.template);
  const first = motionFor(motion, layer, from)!;
  const second = motionFor(motion, layer, to, rule)!;
  const asked = !!(rule?.enter || rule?.exit || to.motion?.enter || from.motion?.exit);
  if (asked) {
    const exit = from.motion?.exit ? first.exit : (rule?.exit ?? first.exit);
    return { kind: 'sequence', exit, enter: second.enter };
  }
  const name = rule?.transition ?? second.transition;
  if (name) return { kind: 'transition', name };
  return { kind: 'overlap', exit: first.exit, enter: second.enter };
}

const LABELS = new Map(
  [...ENTRANCES, ...EXITS, ...LOWER_ENTRANCES, ...LOWER_EXITS, ...TRANSITIONS].map((entry) => [
    entry.id,
    entry.label,
  ]),
);

/** The name people see for a preset, or for the move inside a list of presets. Null if it has none. */
export function motionLabel(presets: string | readonly string[]): string | null {
  for (const name of typeof presets === 'string' ? [presets] : presets) {
    const label = LABELS.get(name);
    if (label) return label;
  }
  return null;
}

/**
 * Turns the theme's motion setting into what the stage runs. Returns null for "plain", which keeps
 * the stage's original fade. An unknown package or preset name is logged and skipped, never fatal:
 * a typo in a theme must not stop a graphic from going to air.
 */
export function resolveMotion(
  config: MotionConfig,
  log: (level: 'info' | 'warn' | 'error', message: string) => void = () => {},
): ResolvedMotion | null {
  if (config.package === 'plain') return null;
  const pkg = config.packages[config.package] ?? BUILT_IN_PACKAGES[config.package];
  if (!pkg) {
    log('warn', `Motion package "${config.package}" does not exist, so the plain fade is used`);
    return null;
  }
  const known = new Set<string>(MOTION_PRESETS);
  const keep = (names: readonly string[]) =>
    names.filter((name) => {
      if (known.has(name)) return true;
      log('warn', `Motion preset "${name}" in package "${config.package}" does not exist`);
      return false;
    });
  const clean = (m: LayerMotion): LayerMotion => ({
    enter: keep(m.enter),
    exit: keep(m.exit),
    ...(m.transition && keep([m.transition]).length ? { transition: m.transition } : {}),
  });
  const cleanRule = (rule: MotionRule): MotionRule => ({
    ...(rule.enter ? { enter: keep(rule.enter) } : {}),
    ...(rule.exit ? { exit: keep(rule.exit) } : {}),
  });
  return {
    name: config.package,
    tokens: pkg.tokens,
    layers: { full: clean(pkg.full), lower: clean(pkg.lower), bug: clean(pkg.bug) },
    templates: Object.fromEntries(
      Object.entries(config.templates).map(([id, rule]) => [id, cleanRule(rule)]),
    ),
    pairs: config.pairs.map((pair) => ({
      ...pair,
      ...cleanRule(pair),
      ...(pair.transition && keep([pair.transition]).length ? {} : { transition: undefined }),
    })),
  };
}

/** The class a preset adds to a graphic. */
export const presetClass = (name: string): string => `xp-${name}`;

// ---------------------------------------------------------------------------------- preparing

type Sides = 'l' | 'm' | 'r';

function sideFor(index: number, count: number): Sides {
  if (count === 1) return 'm';
  const middle = (count - 1) / 2;
  if (Number.isInteger(middle) && index === middle) return 'm';
  return index < middle ? 'l' : 'r';
}

const isVisible = (el: HTMLElement): boolean => !el.hidden && !el.closest('[hidden]');

/**
 * Numbers a graphic's visible panes in reading order. Sets --i on each pane, data-first and
 * data-last on the ends, data-side (l, m or r) unless the template set it, and --n on the root.
 */
export function numberPanes(root: HTMLElement): HTMLElement[] {
  const panes = [...root.querySelectorAll<HTMLElement>('[data-p~="pane"]')].filter(isVisible);
  panes.forEach((pane, index) => {
    pane.style.setProperty('--i', String(index));
    pane.toggleAttribute('data-first', index === 0);
    pane.toggleAttribute('data-last', index === panes.length - 1);
    if (!pane.dataset['side']) pane.dataset['side'] = sideFor(index, panes.length);
  });
  root.style.setProperty('--n', String(panes.length));
  return panes;
}

/** A box in layout pixels, measured from the graphic's own corner. Transforms do not change it. */
function layoutBox(el: HTMLElement, root: HTMLElement) {
  let left = 0;
  let top = 0;
  let node: HTMLElement | null = el;
  while (node && node !== root) {
    left += node.offsetLeft;
    top += node.offsetTop;
    node = node.offsetParent as HTMLElement | null;
  }
  return { left, top, width: el.offsetWidth, height: el.offsetHeight };
}

/**
 * Measures each pane in layout pixels, so a slide can start from or leave to the right screen edge.
 * Sets --pw, --ph (size) and --off-l, --off-r, --off-u, --off-d: how far the pane is from leaving
 * by each edge. Layout pixels ignore the preview's scale, so this is right on the Live screen too.
 * Call it after the graphic is on the page and fonts have loaded, before any preset class is added.
 */
export function measurePanes(root: HTMLElement, stageWidth: number, stageHeight: number): void {
  for (const pane of root.querySelectorAll<HTMLElement>('[data-p~="pane"]')) {
    const box = layoutBox(pane, root);
    const set = (name: string, value: number) =>
      pane.style.setProperty(name, `${Math.round(value)}px`);
    set('--pw', box.width);
    set('--ph', box.height);
    set('--off-l', box.left + box.width);
    set('--off-r', stageWidth - box.left);
    set('--off-u', box.top + box.height);
    set('--off-d', stageHeight - box.top);
  }
}

/** The words of a string, each as an empty-able token with its own text. */
const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/**
 * Splits each title into words that a preset can move one by one:
 * <span class="xp-w" style="--k:0"><span>FINAL</span></span>. The text stays readable and the
 * text content is unchanged. A template that redraws the title later simply replaces the spans.
 */
export function splitTitleWords(root: HTMLElement): void {
  for (const title of root.querySelectorAll<HTMLElement>('[data-p~="title"]')) {
    if (title.querySelector('.xp-w')) continue;
    const words = wordsOf(title.textContent ?? '');
    if (words.length === 0) continue;
    title.textContent = '';
    words.forEach((word, k) => {
      const outer = title.ownerDocument.createElement('span');
      outer.className = 'xp-w';
      outer.style.setProperty('--k', String(k));
      const inner = title.ownerDocument.createElement('span');
      inner.textContent = word;
      outer.append(inner);
      title.append(outer);
      if (k < words.length - 1) title.append(' ');
    });
  }
}

/**
 * Splits full-screen text into words and lines so presets can reveal it line by line or word by
 * word. Lines are found by where the browser wrapped them, so call it after the text is fitted.
 */
export function splitText(root: HTMLElement): void {
  for (const block of root.querySelectorAll<HTMLElement>('[data-p~="text"]')) {
    if (block.querySelector('.xp-wd')) continue;
    const words = wordsOf(block.textContent ?? '');
    if (words.length === 0) continue;
    const doc = block.ownerDocument;
    block.textContent = '';
    const spans = words.map((word, k) => {
      const span = doc.createElement('span');
      span.className = 'xp-wd';
      span.style.setProperty('--k', String(k));
      span.textContent = word;
      block.append(span, ' ');
      return span;
    });
    // Group by wrapped line, then wrap each line in a mask so a line can rise out of it.
    const lines: HTMLElement[][] = [];
    let lastTop: number | null = null;
    for (const span of spans) {
      if (lastTop === null || Math.abs(span.offsetTop - lastTop) > 4) lines.push([]);
      lines[lines.length - 1]?.push(span);
      lastTop = span.offsetTop;
    }
    block.textContent = '';
    lines.forEach((line, l) => {
      const ln = doc.createElement('span');
      ln.className = 'xp-ln';
      ln.style.setProperty('--l', String(l));
      const li = doc.createElement('span');
      li.className = 'xp-li';
      line.forEach((span, index) => {
        li.append(span);
        if (index < line.length - 1) li.append(' ');
      });
      ln.append(li);
      block.append(ln);
    });
  }
}

/** Running animations that will end. Looping ones (the watermark drift) are left out. */
export function finiteAnimations(el: HTMLElement): Animation[] {
  if (typeof el.getAnimations !== 'function') return [];
  return el
    .getAnimations({ subtree: true })
    .filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
}
