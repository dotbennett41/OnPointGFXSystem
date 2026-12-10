// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStage, fitStageToWidth, parseDuration, type Graphic, type Stage } from './stage.ts';

let host: HTMLElement;
let logs: string[];
let stage: Stage;

const graphic = (id: string): Graphic => {
  const element = document.createElement('div');
  element.textContent = id;
  // A browser inherits these from the theme. happy-dom does not inherit custom properties.
  element.style.setProperty('--exit-ms', '300ms');
  element.style.setProperty('--update-ms', '500ms');
  return { id, element };
};
const layer = (name: string) => host.querySelector(`[data-layer="${name}"]`) as HTMLElement;

beforeEach(() => {
  vi.useFakeTimers();
  host = document.createElement('div');
  document.body.append(host);
  logs = [];
  stage = createStage(host, { onLog: (level, message) => logs.push(`${level}: ${message}`) });
});
afterEach(() => {
  vi.useRealTimers();
  host.remove();
});

describe('layers', () => {
  it('has three layers and starts empty and transparent', () => {
    expect(stage.state()).toEqual({ bug: null, lower: null, full: null });
    expect(stage.root.dataset['mode']).toBe('transparent');
    expect(host.querySelectorAll('.xp-layer')).toHaveLength(3);
  });

  it('puts a graphic on its layer and plays the entrance', () => {
    const g = graphic('final');
    stage.take('full', g);
    expect(layer('full').contains(g.element)).toBe(true);
    expect(g.element.classList.contains('xp-enter')).toBe(true);
    expect(g.element.classList.contains('xp-in')).toBe(true);
    expect(stage.state().full).toBe('final');
  });

  it('shows a graphic with no entrance when told not to animate, as after a reload', () => {
    const g = graphic('final');
    stage.take('full', g, { animate: false });
    expect(g.element.classList.contains('xp-enter')).toBe(false);
    expect(g.element.classList.contains('xp-instant')).toBe(true);
  });

  it('keeps layers independent: a lower third does not disturb a full-screen graphic', () => {
    stage.take('full', graphic('final'));
    stage.take('lower', graphic('name'));
    stage.take('bug', graphic('bug'));
    expect(stage.state()).toEqual({ bug: 'bug', lower: 'name', full: 'final' });
  });

  it('clears the lower layer when a full-screen graphic is taken', () => {
    stage.take('lower', graphic('name'));
    stage.take('full', graphic('final'));
    expect(stage.state()).toEqual({ bug: null, lower: null, full: 'final' });
  });

  it('does not touch the bug when a full-screen graphic is taken', () => {
    stage.take('bug', graphic('bug'));
    stage.take('full', graphic('final'));
    expect(stage.state().bug).toBe('bug');
  });
});

describe('exit', () => {
  it('plays the exit and then removes the element', () => {
    const g = graphic('final');
    stage.take('full', g);
    stage.clear('full');
    expect(stage.state().full).toBeNull();
    expect(g.element.classList.contains('xp-out')).toBe(true);
    expect(g.element.isConnected).toBe(true);
    vi.advanceTimersByTime(299);
    expect(g.element.isConnected).toBe(true);
    vi.advanceTimersByTime(2);
    expect(g.element.isConnected).toBe(false);
  });

  it('lets the old graphic exit while the new one enters on the same layer', () => {
    const first = graphic('a');
    const second = graphic('b');
    stage.take('full', first);
    stage.take('full', second);
    expect(first.element.classList.contains('xp-out')).toBe(true);
    expect(second.element.classList.contains('xp-in')).toBe(true);
    expect(stage.state().full).toBe('b');
    vi.advanceTimersByTime(400);
    expect(first.element.isConnected).toBe(false);
    expect(second.element.isConnected).toBe(true);
  });

  it('clearing an empty layer does nothing', () => {
    expect(() => stage.clear('lower')).not.toThrow();
  });

  it('uses a duration from the theme, in seconds or milliseconds', () => {
    const g = graphic('x');
    g.element.style.setProperty('--exit-ms', '0.1s');
    stage.take('lower', g);
    stage.clear('lower');
    vi.advanceTimersByTime(101);
    expect(g.element.isConnected).toBe(false);
  });

  it('panic cuts every layer, and anything still exiting, at once', () => {
    const exiting = graphic('old');
    stage.take('full', exiting);
    stage.clear('full');
    const a = graphic('a');
    const b = graphic('b');
    stage.take('full', a);
    stage.take('bug', b);
    stage.panic();
    expect(stage.state()).toEqual({ bug: null, lower: null, full: null });
    for (const g of [exiting, a, b]) expect(g.element.isConnected).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(logs).toEqual([]);
  });
});

describe('update in place', () => {
  it('edits the element and plays the update transition without cutting', () => {
    const g = graphic('final');
    stage.take('full', g);
    stage.update('full', 'final', (el) => (el.textContent = 'new score'));
    expect(g.element.textContent).toBe('new score');
    expect(g.element.classList.contains('xp-update')).toBe(true);
    expect(g.element.classList.contains('xp-out')).toBe(false);
    vi.advanceTimersByTime(501);
    expect(g.element.classList.contains('xp-update')).toBe(false);
    expect(stage.state().full).toBe('final');
  });

  it('ignores and logs an update for something that is not on air', () => {
    stage.take('full', graphic('final'));
    stage.update('full', 'other', () => {
      throw new Error('should not run');
    });
    stage.update('lower', 'name', () => {});
    expect(logs).toHaveLength(2);
    expect(logs[0]).toContain('holds final');
    expect(logs[1]).toContain('holds nothing');
  });

  it('leaves the graphic as it was, and logs, when the change throws', () => {
    const g = graphic('final');
    stage.take('full', g);
    stage.update('full', 'final', () => {
      throw new Error('bad data');
    });
    expect(logs[0]).toContain('bad data');
    expect(g.element.classList.contains('xp-update')).toBe(false);
    expect(stage.state().full).toBe('final');
  });
});

describe('modes and guides', () => {
  it('switches output mode', () => {
    stage.setMode('green');
    expect(stage.root.dataset['mode']).toBe('green');
    stage.setMode('key');
    expect(stage.root.dataset['mode']).toBe('key');
  });

  it('shows the title-safe guide only when asked', () => {
    const guide = host.querySelector('.xp-safe-guide') as HTMLElement;
    expect(guide.hidden).toBe(true);
    stage.setSafeGuide(true);
    expect(guide.hidden).toBe(false);
    stage.setSafeGuide(false);
    expect(guide.hidden).toBe(true);
  });

  it('turns a margin fraction into pixels, and limits a silly one', () => {
    stage.setSafeMargin(0.05);
    expect(stage.root.style.getPropertyValue('--safe-x')).toBe('96px');
    expect(stage.root.style.getPropertyValue('--safe-y')).toBe('54px');
    stage.setSafeMargin(0.9);
    expect(stage.root.style.getPropertyValue('--safe-x')).toBe('384px');
  });

  it('scales the stage for a preview', () => {
    const box = document.createElement('div');
    fitStageToWidth(stage, box, 480);
    expect(box.style.height).toBe('270px');
    expect(stage.root.style.transform).toBe('scale(0.25)');
  });
});

describe('parseDuration', () => {
  it('reads ms and s, and falls back on anything else', () => {
    expect(parseDuration('250ms', 1)).toBe(250);
    expect(parseDuration(' 0.4s ', 1)).toBe(400);
    expect(parseDuration('', 7)).toBe(7);
    expect(parseDuration('fast', 7)).toBe(7);
    expect(parseDuration('-5ms', 7)).toBe(0);
  });
});

describe('the background', () => {
  const withBg = (id: string, bg?: string): Graphic => {
    const g = graphic(id);
    if (bg !== undefined) g.element.dataset['bg'] = bg;
    return g;
  };
  const sheets = () => [...host.querySelectorAll<HTMLElement>('.xp-back-sheet')];
  const shown = () => sheets().filter((s) => s.classList.contains('xp-on'));

  it('is off until a full-screen graphic arrives, and sits under every layer', () => {
    expect(shown()).toHaveLength(0);
    expect(host.querySelector('.xp-back')).not.toBeNull();
    stage.take('lower', withBg('name', 'mbb'));
    expect(shown()).toHaveLength(0);
    stage.take('bug', withBg('bug', 'mbb'));
    expect(shown()).toHaveLength(0);
  });

  it('comes up with the graphic and takes the name it asked for', () => {
    stage.take('full', withBg('final', 'mbb'));
    expect(shown()).toHaveLength(1);
    expect(shown()[0]!.dataset['bg']).toBe('mbb');
  });

  it('is the flat color when the graphic asks for nothing', () => {
    stage.take('full', withBg('text'));
    expect(shown()).toHaveLength(1);
    expect(shown()[0]!.dataset['bg']).toBe('');
  });

  it('stays put while one graphic is taken over another for the same sport', () => {
    stage.take('full', withBg('a', 'mbb'));
    const before = shown()[0]!;
    stage.take('full', withBg('b', 'mbb'));
    expect(shown()).toEqual([before]);
    vi.advanceTimersByTime(5000);
    expect(shown()).toEqual([before]);
  });

  it('dissolves into another background rather than cutting', () => {
    stage.take('full', withBg('a', 'mbb'));
    stage.take('full', withBg('b'));
    expect(shown()).toHaveLength(1);
    expect(shown()[0]!.dataset['bg']).toBe('');
    stage.take('full', withBg('c', 'wbb'));
    expect(shown()[0]!.dataset['bg']).toBe('wbb');
  });

  it('goes away after the last full-screen graphic has finished leaving, not before', () => {
    stage.take('full', withBg('a', 'mbb'));
    stage.clear('full');
    expect(shown()).toHaveLength(1); // the graphic is still exiting
    vi.advanceTimersByTime(400);
    expect(shown()).toHaveLength(0);
  });

  it('is for full-screen graphics only: a lower third on its own gets none', () => {
    stage.take('full', withBg('a', 'mbb'));
    stage.take('lower', withBg('name', 'mbb'));
    stage.clear('full');
    vi.advanceTimersByTime(400);
    expect(shown()).toHaveLength(0); // a lower third floats over video: no background for it
    expect(stage.state().lower).toBe('name');
  });

  it('follows an update that changes the sport', () => {
    stage.take('full', withBg('a', 'mbb'));
    stage.update('full', 'a', (el) => {
      el.dataset['bg'] = 'wbb';
    });
    expect(shown()[0]!.dataset['bg']).toBe('wbb');
  });

  it('is cut at once by Panic, with no fade', () => {
    stage.take('full', withBg('a', 'mbb'));
    stage.panic();
    expect(shown()).toHaveLength(0);
    expect(host.querySelector('.xp-back')!.classList.contains('xp-instant')).toBe(true);
  });

  it('shows at once, with no fade, when a reload redraws what was on air', () => {
    stage.take('full', withBg('a', 'mbb'), { animate: false });
    expect(shown()).toHaveLength(1);
    expect(host.querySelector('.xp-back')!.classList.contains('xp-instant')).toBe(true);
  });
});
