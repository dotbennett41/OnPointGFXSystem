// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BUILT_IN_PACKAGES,
  MOTION_PRESETS,
  MotionConfig,
  measurePanes,
  numberPanes,
  resolveMotion,
  splitTitleWords,
} from './motion.ts';
import { EXIT_CAP_MS, TRANSITION_CAP_MS, createStage, type Graphic, type Stage } from './stage.ts';
import { ThemeConfig, applyThemeConfig } from './theme.ts';

const resolved = (name: string) => {
  const m = resolveMotion(MotionConfig.parse({ package: name }));
  if (!m) throw new Error(`no package ${name}`);
  return m;
};

/** A graphic with a title block and three panes, the shape the Reading Pane templates have. */
const panes = (id: string, count = 3): Graphic => {
  const element = document.createElement('div');
  element.innerHTML =
    `<div data-p="head"><div data-p="title">Final score</div><div data-p="sub">Sat</div></div>` +
    Array.from({ length: count }, () => `<div data-p="pane">x</div>`).join('');
  return { id, element };
};

/** happy-dom has no animation engine, so this stands in for the browser's. */
interface FakeAnimation {
  effect: { getTiming: () => { iterations: number } };
  finished: Promise<unknown>;
}
let finishAll: () => void;
let animations: FakeAnimation[];
function installAnimations(count: number, looping = 0): void {
  let release!: () => void;
  const finished = new Promise<unknown>((resolve) => (release = () => resolve(undefined)));
  finishAll = release;
  animations = [
    ...Array.from({ length: count }, () => ({
      effect: { getTiming: () => ({ iterations: 1 }) },
      finished,
    })),
    ...Array.from({ length: looping }, () => ({
      effect: { getTiming: () => ({ iterations: Infinity }) },
      finished: new Promise<unknown>(() => {}),
    })),
  ];
}

let host: HTMLElement;
let stage: Stage;
let logs: string[];
const layer = (name: string) => host.querySelector(`[data-layer="${name}"]`) as HTMLElement;
const flush = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  logs = [];
  stage = createStage(host, { onLog: (level, message) => logs.push(`${level}: ${message}`) });
  installAnimations(2);
  (HTMLElement.prototype as unknown as { getAnimations: () => FakeAnimation[] }).getAnimations =
    () => animations;
});
afterEach(() => {
  vi.useRealTimers();
  host.remove();
  delete (HTMLElement.prototype as unknown as { getAnimations?: unknown }).getAnimations;
});

describe('motion packages', () => {
  it('has the four starter packages, each built only from presets that exist', () => {
    const known = new Set<string>(MOTION_PRESETS);
    expect(Object.keys(BUILT_IN_PACKAGES).sort()).toEqual([
      'broadcast',
      'clean',
      'punchy',
      'tech-wipe',
    ]);
    for (const pkg of Object.values(BUILT_IN_PACKAGES)) {
      for (const layerMotion of [pkg.full, pkg.lower, pkg.bug]) {
        for (const name of [
          ...layerMotion.enter,
          ...layerMotion.exit,
          ...(layerMotion.transition ? [layerMotion.transition] : []),
        ]) {
          expect(known.has(name), name).toBe(true);
        }
      }
    }
  });

  it('keeps the plain fade for "plain" and for a package that does not exist, and says so', () => {
    const log: string[] = [];
    expect(resolveMotion(MotionConfig.parse({}))).toBeNull();
    expect(
      resolveMotion(MotionConfig.parse({ package: 'nope' }), (_l, m) => log.push(m)),
    ).toBeNull();
    expect(log[0]).toContain('nope');
  });

  it('skips a preset that does not exist instead of failing', () => {
    const log: string[] = [];
    const config = MotionConfig.parse({
      package: 'mine',
      packages: {
        mine: {
          full: { enter: ['in-open', 'in-banana'], exit: ['out-close'] },
          lower: { enter: [], exit: [] },
          bug: { enter: [], exit: [] },
        },
      },
    });
    const m = resolveMotion(config, (_l, message) => log.push(message));
    expect(m?.layers.full.enter).toEqual(['in-open']);
    expect(log[0]).toContain('in-banana');
  });

  it('is reachable from theme.json and applies tokens to the stage', () => {
    const config = ThemeConfig.parse({ name: 't', motion: { package: 'punchy' } });
    applyThemeConfig(stage, config);
    expect(stage.root.dataset['motion']).toBe('punchy');
    expect(stage.root.style.getPropertyValue('--dur')).toBe('450ms');
    applyThemeConfig(stage, ThemeConfig.parse({ name: 't' }));
    expect(stage.root.dataset['motion']).toBe('plain');
    expect(stage.root.style.getPropertyValue('--dur')).toBe('');
  });

  it('a theme with no motion section keeps the plain fade', () => {
    expect(ThemeConfig.parse({ name: 'old' }).motion.package).toBe('plain');
  });
});

describe('preparing a graphic', () => {
  it('numbers panes in reading order and marks the ends and the sides', () => {
    const g = panes('a', 3);
    const found = numberPanes(g.element);
    expect(found).toHaveLength(3);
    expect(found.map((p) => p.style.getPropertyValue('--i'))).toEqual(['0', '1', '2']);
    expect(found.map((p) => p.dataset['side'])).toEqual(['l', 'm', 'r']);
    expect(found[0]?.hasAttribute('data-first')).toBe(true);
    expect(found[2]?.hasAttribute('data-last')).toBe(true);
    expect(g.element.style.getPropertyValue('--n')).toBe('3');
  });

  it('treats a single pane as the middle and skips hidden panes', () => {
    const g = panes('a', 3);
    (g.element.querySelectorAll('[data-p="pane"]')[2] as HTMLElement).hidden = true;
    expect(numberPanes(g.element)).toHaveLength(2);
    const one = panes('b', 1);
    expect(numberPanes(one.element)[0]?.dataset['side']).toBe('m');
  });

  it('does not overwrite a side the template set itself', () => {
    const g = panes('a', 3);
    (g.element.querySelectorAll('[data-p="pane"]')[1] as HTMLElement).dataset['side'] = 'r';
    numberPanes(g.element);
    expect((g.element.querySelectorAll('[data-p="pane"]')[1] as HTMLElement).dataset['side']).toBe(
      'r',
    );
  });

  it('measures each pane against the screen edges', () => {
    const g = panes('a', 1);
    const pane = g.element.querySelector('[data-p="pane"]') as HTMLElement;
    Object.defineProperty(pane, 'offsetWidth', { value: 400 });
    Object.defineProperty(pane, 'offsetHeight', { value: 800 });
    Object.defineProperty(pane, 'offsetLeft', { value: 100 });
    Object.defineProperty(pane, 'offsetTop', { value: 200 });
    measurePanes(g.element, 1920, 1080);
    const get = (name: string) => pane.style.getPropertyValue(name);
    expect(get('--pw')).toBe('400px');
    expect(get('--off-l')).toBe('500px');
    expect(get('--off-r')).toBe('1820px');
    expect(get('--off-u')).toBe('1000px');
    expect(get('--off-d')).toBe('880px');
  });

  it('splits a title into words and keeps its text', () => {
    const g = panes('a');
    splitTitleWords(g.element);
    const title = g.element.querySelector('[data-p="title"]') as HTMLElement;
    expect(title.textContent).toBe('Final score');
    expect(title.querySelectorAll('.xp-w')).toHaveLength(2);
    splitTitleWords(g.element); // a second call changes nothing
    expect(title.querySelectorAll('.xp-w')).toHaveLength(2);
  });
});

describe('entering with motion', () => {
  it('adds the layer presets and numbers the panes', () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('final');
    stage.take('full', g);
    const cl = g.element.classList;
    expect(cl.contains('xp-motion')).toBe(true);
    expect(cl.contains('xp-in-open')).toBe(true);
    expect(cl.contains('xp-p-rule-center')).toBe(true);
    expect(cl.contains('xp-plain-in')).toBe(false);
    expect(g.element.style.getPropertyValue('--n')).toBe('3');
  });

  it('shows a graphic that has nothing for the presets with a plain fade, not a cut', () => {
    stage.setMotion(resolved('tech-wipe'));
    installAnimations(0);
    const g = panes('final');
    stage.take('full', g);
    expect(g.element.classList.contains('xp-plain-in')).toBe(true);
  });

  it('puts a graphic up with no motion when told not to animate, as after a reload', () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('final');
    stage.take('full', g, { animate: false });
    expect(g.element.classList.contains('xp-instant')).toBe(true);
    expect(g.element.classList.contains('xp-in-open')).toBe(false);
  });

  it('uses the lower-third presets on the lower layer', () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('lt');
    stage.take('lower', g);
    expect(g.element.classList.contains('xp-lt-stack')).toBe(true);
  });

  it('keeps the original fade when no motion is set', () => {
    const g = panes('final');
    stage.take('full', g);
    expect(g.element.classList.contains('xp-motion')).toBe(false);
    expect(g.element.classList.contains('xp-enter')).toBe(true);
  });
});

describe('leaving with motion', () => {
  it('stays on air until the exit animations finish, then goes', async () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('final');
    stage.take('full', g);
    stage.clear('full');
    expect(g.element.classList.contains('xp-out-close')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(layer('full').contains(g.element)).toBe(true);
    finishAll();
    await flush();
    expect(layer('full').contains(g.element)).toBe(false);
  });

  it('is cut at the hard cap if an animation never ends', () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('final');
    stage.take('full', g);
    stage.clear('full');
    vi.advanceTimersByTime(EXIT_CAP_MS - 1);
    expect(layer('full').contains(g.element)).toBe(true);
    vi.advanceTimersByTime(2);
    expect(layer('full').contains(g.element)).toBe(false);
  });

  it('ignores a looping animation, such as the watermark drift, when deciding it is done', async () => {
    stage.setMotion(resolved('tech-wipe'));
    installAnimations(1, 1);
    const g = panes('final');
    stage.take('full', g);
    stage.clear('full');
    finishAll();
    await flush();
    expect(layer('full').contains(g.element)).toBe(false);
  });

  it('fades out a graphic with nothing tagged, on a short timer', () => {
    stage.setMotion(resolved('tech-wipe'));
    installAnimations(0);
    const g = panes('final');
    stage.take('full', g);
    stage.clear('full');
    expect(g.element.classList.contains('xp-plain-out')).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(layer('full').contains(g.element)).toBe(false);
  });

  it('panic cuts a graphic in the middle of its exit', () => {
    stage.setMotion(resolved('tech-wipe'));
    const g = panes('final');
    stage.take('full', g);
    stage.clear('full');
    stage.panic();
    expect(layer('full').contains(g.element)).toBe(false);
  });
});

describe('transitions between graphics', () => {
  it('plays the layer transition with the old graphic as ga and the new one as gb', () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a', 3);
    const b = panes('b', 2);
    stage.take('full', a);
    stage.take('full', b);
    expect(layer('full').classList.contains('xp-tr-push-up')).toBe(true);
    expect(a.element.classList.contains('xp-ga')).toBe(true);
    expect(b.element.classList.contains('xp-gb')).toBe(true);
    expect(layer('full').style.getPropertyValue('--go-n')).toBe('3');
    expect(stage.state().full).toBe('b');
    expect(layer('full').contains(a.element)).toBe(true);
  });

  it('removes the old graphic and the transition when the animations end', async () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a');
    const b = panes('b');
    stage.take('full', a);
    stage.take('full', b);
    finishAll();
    await flush();
    expect(layer('full').contains(a.element)).toBe(false);
    expect(layer('full').classList.contains('xp-tr-push-up')).toBe(false);
    expect(b.element.classList.contains('xp-gb')).toBe(false);
    expect(layer('full').contains(b.element)).toBe(true);
  });

  it('is cut over at the cap if the animations never end', () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a');
    const b = panes('b');
    stage.take('full', a);
    stage.take('full', b);
    vi.advanceTimersByTime(TRANSITION_CAP_MS + 1);
    expect(layer('full').contains(a.element)).toBe(false);
    expect(layer('full').contains(b.element)).toBe(true);
  });

  it('finishes one transition at once when a third graphic is taken', () => {
    stage.setMotion(resolved('tech-wipe'));
    const [a, b, c] = [panes('a'), panes('b'), panes('c')] as [Graphic, Graphic, Graphic];
    stage.take('full', a);
    stage.take('full', b);
    stage.take('full', c);
    expect(layer('full').contains(a.element)).toBe(false);
    expect(a.element.classList.contains('xp-ga')).toBe(true);
    expect(stage.state().full).toBe('c');
    expect(b.element.classList.contains('xp-ga')).toBe(true);
  });

  it('does not hang when the graphics have nothing for the transition', () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a');
    stage.take('full', a);
    installAnimations(0);
    const b = panes('b');
    stage.take('full', b);
    expect(layer('full').contains(a.element)).toBe(false);
    expect(layer('full').contains(b.element)).toBe(true);
    expect(b.element.classList.contains('xp-plain-in')).toBe(true);
  });

  it('panic cuts both graphics and clears the transition', () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a');
    const b = panes('b');
    stage.take('full', a);
    stage.take('full', b);
    stage.panic();
    expect(layer('full').children).toHaveLength(0);
    expect(layer('full').classList.contains('xp-tr-push-up')).toBe(false);
  });

  it('exits the old graphic and enters the new one together on a layer with no transition', () => {
    stage.setMotion(resolved('tech-wipe'));
    const a = panes('a');
    const b = panes('b');
    stage.take('lower', a);
    stage.take('lower', b);
    expect(a.element.classList.contains('xp-out')).toBe(true);
    expect(b.element.classList.contains('xp-lt-stack')).toBe(true);
  });
});
