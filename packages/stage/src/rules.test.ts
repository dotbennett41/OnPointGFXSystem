// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MotionConfig, applyRule, findPair, resolveMotion } from './motion.ts';
import { createStage, type Graphic, type Stage } from './stage.ts';

// What a theme can say about one template, one back-to-back pair and one item. The stage picks the
// motion in this order: the package, the template's rule, the pair's rule, then the item's choice.

const config = (extra: Record<string, unknown> = {}) =>
  MotionConfig.parse({ package: 'tech-wipe', ...extra });
const resolved = (extra: Record<string, unknown> = {}, log?: (l: string, m: string) => void) => {
  const m = resolveMotion(config(extra), log);
  if (!m) throw new Error('no motion');
  return m;
};

const graphic = (id: string, template: string, extra: Partial<Graphic> = {}): Graphic => {
  const element = document.createElement('div');
  element.innerHTML =
    `<div data-p="head"><div data-p="title">Title</div></div>` +
    `<div data-p="pane">x</div><div data-p="pane">y</div><div data-p="pane">z</div>`;
  return { id, element, template, ...extra };
};

let host: HTMLElement;
let stage: Stage;
let logs: string[];
const layer = (name: string) => host.querySelector(`[data-layer="${name}"]`) as HTMLElement;
/** happy-dom has no animation engine. A transition cuts over at once unless something is animating. */
const pretendAnimating = () => {
  const running = {
    effect: { getTiming: () => ({ iterations: 1 }) },
    finished: new Promise<unknown>(() => {}),
  };
  (HTMLElement.prototype as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [
    running,
  ];
};
const has = (g: Graphic, cls: string) => g.element.classList.contains(cls);

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  logs = [];
  stage = createStage(host, { onLog: (level, message) => logs.push(`${level}: ${message}`) });
});
afterEach(() => {
  delete (HTMLElement.prototype as unknown as { getAnimations?: unknown }).getAnimations;
  vi.useRealTimers();
  host.remove();
});

describe('applying a rule to a layer', () => {
  const base = { enter: ['in-open', 'p-title-track', 'p-rule-center'], exit: ['out-close'] };

  it('an in- preset replaces the package entrance and keeps its parts', () => {
    expect(applyRule(base, { enter: ['in-fade'] }).enter).toEqual([
      'p-title-track',
      'p-rule-center',
      'in-fade',
    ]);
  });

  it('a rule with only parts adds them and keeps the package entrance', () => {
    expect(applyRule(base, { enter: ['p-win-grow'] }).enter).toEqual([...base.enter, 'p-win-grow']);
  });

  it('an exit replaces the package exit, and no rule changes nothing', () => {
    expect(applyRule(base, { exit: ['out-fade'] }).exit).toEqual(['out-fade']);
    expect(applyRule(base, undefined)).toBe(base);
    expect(applyRule(base, { enter: [], exit: [] })).toEqual(base);
  });
});

describe('reading the rules from a theme', () => {
  it('has none by default, so existing themes are unchanged', () => {
    const m = resolved();
    expect(m.templates).toEqual({});
    expect(m.pairs).toEqual([]);
  });

  it('drops a preset that does not exist and says so, and keeps the rest', () => {
    const entries: string[] = [];
    const m = resolved(
      {
        templates: { 'final-score': { enter: ['in-nope', 'in-fade'] } },
        pairs: [{ from: 'a', to: 'b', exit: ['out-nope'], transition: 'tr-nope' }],
      },
      (l, msg) => entries.push(`${l}: ${msg}`),
    );
    expect(m.templates['final-score']?.enter).toEqual(['in-fade']);
    expect(m.pairs[0]?.exit).toEqual([]);
    expect(m.pairs[0]?.transition).toBeUndefined();
    expect(entries.length).toBe(3);
  });

  it('matches a pair by template, with * for any, first rule winning', () => {
    const pairs = config({
      pairs: [
        { from: 'matchup-preview', to: 'head-to-head', exit: ['out-close'] },
        { from: '*', to: 'head-to-head', transition: 'tr-cut' },
      ],
    }).pairs;
    expect(findPair(pairs, 'matchup-preview', 'head-to-head')?.exit).toEqual(['out-close']);
    expect(findPair(pairs, 'standings', 'head-to-head')?.transition).toBe('tr-cut');
    expect(findPair(pairs, 'standings', 'player-card')).toBeUndefined();
    expect(findPair(pairs, undefined, 'head-to-head')).toBeUndefined();
  });
});

describe('a template rule', () => {
  it('changes the entrance for that template only', () => {
    stage.setMotion(resolved({ templates: { 'final-score': { enter: ['in-fade'] } } }));
    const a = graphic('a', 'final-score');
    const b = graphic('b', 'standings');
    stage.take('full', a);
    expect(has(a, 'xp-in-fade')).toBe(true);
    expect(has(a, 'xp-in-open')).toBe(false);
    expect(has(a, 'xp-p-title-track')).toBe(true); // the package's parts stay
    stage.panic();
    stage.take('full', b);
    expect(has(b, 'xp-in-open')).toBe(true);
  });

  it('changes how that template leaves', () => {
    stage.setMotion(resolved({ templates: { 'final-score': { exit: ['out-fade'] } } }));
    const a = graphic('a', 'final-score');
    stage.take('full', a);
    stage.clear('full');
    expect(has(a, 'xp-out-fade')).toBe(true);
    expect(has(a, 'xp-out-close')).toBe(false);
  });
});

describe('a back-to-back pair rule', () => {
  const pair = {
    from: 'matchup-preview',
    to: 'head-to-head',
    exit: ['out-close'],
    enter: ['in-open'],
  };

  it('has the first graphic leave completely, and only then brings the second in', () => {
    stage.setMotion(
      resolved({
        pairs: [pair],
        templates: { 'matchup-preview': { exit: ['out-fade'] } },
      }),
    );
    const a = graphic('a', 'matchup-preview');
    const b = graphic('b', 'head-to-head');
    stage.take('full', a);
    stage.take('full', b);
    // the pair's exit beats the template's exit for the first graphic
    expect(has(a, 'xp-out-close')).toBe(true);
    expect(has(a, 'xp-out-fade')).toBe(false);
    // the second is on the books (state follows it) but not on the stage yet
    expect(stage.state().full).toBe('b');
    expect(layer('full').contains(b.element)).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(layer('full').contains(a.element)).toBe(false);
    expect(layer('full').contains(b.element)).toBe(true);
    expect(has(b, 'xp-in-open')).toBe(true);
    expect(layer('full').className).not.toMatch(/xp-tr-/);
  });

  it('does not apply to other pairs, which keep the package transition', () => {
    pretendAnimating();
    stage.setMotion(resolved({ pairs: [pair] }));
    const a = graphic('a', 'standings');
    const b = graphic('b', 'head-to-head');
    stage.take('full', a);
    stage.take('full', b);
    expect(layer('full').classList.contains('xp-tr-push-up')).toBe(true);
  });

  it('a pair that names only a transition uses it in place of the package transition', () => {
    pretendAnimating();
    stage.setMotion(resolved({ pairs: [{ from: '*', to: '*', transition: 'tr-crossfade' }] }));
    stage.take('full', graphic('a', 'standings'));
    stage.take('full', graphic('b', 'player-card'));
    expect(layer('full').classList.contains('xp-tr-crossfade')).toBe(true);
    expect(layer('full').classList.contains('xp-tr-push-up')).toBe(false);
  });

  it('Panic while the first is leaving means the second never appears', () => {
    stage.setMotion(resolved({ pairs: [pair] }));
    const a = graphic('a', 'matchup-preview');
    const b = graphic('b', 'head-to-head');
    stage.take('full', a);
    stage.take('full', b);
    stage.panic();
    vi.advanceTimersByTime(5000);
    expect(layer('full').children.length).toBe(0);
    expect(layer('full').contains(b.element)).toBe(false);
    expect(stage.state().full).toBeNull();
  });

  it('a clear while the first is leaving also cancels the second', () => {
    stage.setMotion(resolved({ pairs: [pair] }));
    stage.take('full', graphic('a', 'matchup-preview'));
    const b = graphic('b', 'head-to-head');
    stage.take('full', b);
    stage.clear('full');
    vi.advanceTimersByTime(5000);
    expect(layer('full').contains(b.element)).toBe(false);
    expect(stage.state().full).toBeNull();
  });

  it('a newer take while the first is leaving wins, with no flash of the one in between', () => {
    stage.setMotion(resolved({ pairs: [pair] }));
    stage.take('full', graphic('a', 'matchup-preview'));
    const b = graphic('b', 'head-to-head');
    const c = graphic('c', 'standings');
    stage.take('full', b);
    stage.take('full', c);
    vi.advanceTimersByTime(5000);
    expect(layer('full').contains(b.element)).toBe(false);
    expect(layer('full').contains(c.element)).toBe(true);
    expect(stage.state().full).toBe('c');
  });
});

describe('a choice made on one item', () => {
  it('beats the template rule for how it comes in', () => {
    stage.setMotion(resolved({ templates: { 'final-score': { enter: ['in-fade'] } } }));
    const a = graphic('a', 'final-score', { motion: { enter: 'in-slide-up' } });
    stage.take('full', a);
    expect(has(a, 'xp-in-slide-up')).toBe(true);
    expect(has(a, 'xp-in-fade')).toBe(false);
  });

  it('beats the pair rule, and the pair rule still decides how the first one leaves', () => {
    stage.setMotion(
      resolved({
        pairs: [
          { from: 'matchup-preview', to: 'head-to-head', exit: ['out-close'], enter: ['in-open'] },
        ],
      }),
    );
    const a = graphic('a', 'matchup-preview');
    const b = graphic('b', 'head-to-head', { motion: { enter: 'in-drop' } });
    stage.take('full', a);
    stage.take('full', b);
    expect(has(a, 'xp-out-close')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(has(b, 'xp-in-drop')).toBe(true);
    expect(has(b, 'xp-in-open')).toBe(false);
  });

  it('a chosen exit is what plays when it is cleared', () => {
    stage.setMotion(resolved());
    const a = graphic('a', 'standings', { motion: { exit: 'out-slide-down' } });
    stage.take('full', a);
    stage.clear('full');
    expect(has(a, 'xp-out-slide-down')).toBe(true);
    expect(has(a, 'xp-out-close')).toBe(false);
  });

  it('asking for a different way in takes the first graphic out first, in place of the push', () => {
    stage.setMotion(resolved());
    const a = graphic('a', 'standings');
    const b = graphic('b', 'player-card', { motion: { enter: 'in-fade' } });
    stage.take('full', a);
    stage.take('full', b);
    expect(layer('full').className).not.toMatch(/xp-tr-/);
    expect(has(a, 'xp-out-close')).toBe(true); // a leaves the way it came in to leave
    vi.advanceTimersByTime(1000);
    expect(has(b, 'xp-in-fade')).toBe(true);
  });

  it('a preset that is not an entrance or exit is ignored and logged, never fatal', () => {
    stage.setMotion(resolved());
    const a = graphic('a', 'standings', { motion: { enter: 'out-fade', exit: 'in-fade' } });
    stage.take('full', a);
    expect(has(a, 'xp-in-open')).toBe(true);
    stage.clear('full');
    expect(has(a, 'xp-out-close')).toBe(true);
    expect(logs.filter((l) => l.startsWith('warn')).length).toBe(2);
  });

  it('does nothing when the choice is empty (Auto)', () => {
    stage.setMotion(resolved());
    const a = graphic('a', 'standings', { motion: {} });
    stage.take('full', a);
    expect(has(a, 'xp-in-open')).toBe(true);
    expect(logs).toEqual([]);
  });

  it('a lower third takes lower-third moves, and not full-screen ones', () => {
    stage.setMotion(resolved());
    const a = graphic('a', 'lower-third-name', { motion: { enter: 'lt-rise' } });
    stage.take('lower', a);
    expect(has(a, 'xp-lt-rise')).toBe(true);
    expect(has(a, 'xp-lt-stack')).toBe(false);
    const b = graphic('b', 'lower-third-name', { motion: { enter: 'in-drop' } });
    stage.clear('lower');
    stage.take('lower', b);
    expect(has(b, 'xp-lt-stack')).toBe(true);
    expect(logs.join()).toContain('in-drop');
  });

  it('is not used when the theme has no motion, which keeps the plain fade', () => {
    stage.setMotion(null);
    const a = graphic('a', 'standings', { motion: { enter: 'in-fade' } });
    stage.take('full', a);
    expect(has(a, 'xp-in-fade')).toBe(false);
    expect(has(a, 'xp-enter')).toBe(true);
  });
});
