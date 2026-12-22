// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createControlLink, createMemoryHub, type ControlLink } from '@extra-point/messaging';
import { templates } from '@extra-point/templates';
import { startOutput, type OutputApp } from './output-app.ts';

const flush = () => vi.advanceTimersByTimeAsync(0);

const lower = (name: string, title: string | null = null) => ({
  id: 'lower-name',
  template: 'lower-third-name',
  data: { name, title },
});
const finalScore = (home = 78) => ({
  id: 'final-1',
  template: 'final-score',
  data: {
    status: 'final',
    statusLabel: 'FINAL',
    away: { name: 'Liberty', abbrev: 'LIB', score: 71 },
    home: { name: 'Western Kentucky', abbrev: 'WKU', score: home },
  },
});

let host: HTMLElement;
let control: ControlLink;
let app: OutputApp;
let logs: string[];

beforeEach(async () => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="host"></div>';
  host = document.getElementById('host') as HTMLElement;
  const hub = createMemoryHub();
  control = createControlLink({ transport: hub.connect() });
  logs = [];
  control.onLog((level, message) => logs.push(`${level}: ${message}`));
  app = startOutput({
    host,
    transport: hub.connect(),
    templates,
    readTokens: () => ({ panel: '#1f2328', backdrop: '#16191d' }),
  });
  await flush();
});
afterEach(() => {
  app.dispose();
  control.dispose();
  vi.useRealTimers();
});

const text = (slot: string) => host.querySelector(`[data-slot="${slot}"]`)?.textContent;

describe('output app', () => {
  it('sizes the text before the motion is prepared, so the title can still roll word by word', async () => {
    const { resolveMotion, MotionConfig } = await import('@extra-point/stage');
    app.stage.setMotion(resolveMotion(MotionConfig.parse({ package: 'tech-wipe' })));
    const first = finalScore();
    control.take('full', { ...first, data: { ...first.data, headline: 'Hilltoppers win' } });
    await flush();
    const title = host.querySelector('[data-p~="title"]') as HTMLElement;
    expect(title.dataset['fit']).toBeDefined();
    expect(title.querySelectorAll('.xp-w')).toHaveLength(2);
  });

  it("hands the stage the graphic's template and the operator's motion choice", async () => {
    const { resolveMotion, MotionConfig } = await import('@extra-point/stage');
    app.stage.setMotion(resolveMotion(MotionConfig.parse({ package: 'tech-wipe' })));
    control.take('full', { ...finalScore(), motion: { enter: 'in-drop', exit: 'out-fade' } });
    await flush();
    const el = host.querySelector('.xp-t-final-score') as HTMLElement;
    expect(el.classList.contains('xp-in-drop')).toBe(true);
    expect(el.classList.contains('xp-in-open')).toBe(false);
    control.clear('full');
    await flush();
    expect(el.classList.contains('xp-out-fade')).toBe(true);
  });

  it('a graphic with no choice keeps the theme motion', async () => {
    const { resolveMotion, MotionConfig } = await import('@extra-point/stage');
    app.stage.setMotion(resolveMotion(MotionConfig.parse({ package: 'tech-wipe' })));
    control.take('full', finalScore());
    await flush();
    expect(
      (host.querySelector('.xp-t-final-score') as HTMLElement).classList.contains('xp-in-open'),
    ).toBe(true);
  });

  it('draws a take, updates it in place and clears it', async () => {
    control.take('full', finalScore());
    await flush();
    expect(text('home-score')).toBe('78');
    expect(app.stage.state().full).toBe('final-1');

    const element = host.querySelector('.xp-t-final-score');
    control.update('full', 'final-1', finalScore(80).data);
    await flush();
    expect(text('home-score')).toBe('80');
    // Updated in place: the same element, not a new one.
    expect(host.querySelector('.xp-t-final-score')).toBe(element);

    control.clear('full');
    await vi.advanceTimersByTimeAsync(1000);
    expect(app.stage.state().full).toBeNull();
  });

  it('keeps a lower third when a lower is taken over a full graphic, and drops it for a full take', async () => {
    control.take('lower', lower('Sam Rivera', 'Play-by-play'));
    control.take('full', finalScore());
    await flush();
    expect(app.stage.state()).toEqual({ bug: null, lower: null, full: 'final-1' });
    control.take('lower', lower('Sam Rivera'));
    await flush();
    expect(app.stage.state().lower).toBe('lower-name');
    expect(app.stage.state().full).toBe('final-1');
  });

  it('cuts everything on panic', async () => {
    control.take('full', finalScore());
    control.take('lower', lower('Sam Rivera'));
    await flush();
    control.panic();
    await flush();
    expect(app.stage.state()).toEqual({ bug: null, lower: null, full: null });
    expect(host.querySelector('.xp-t-final-score')).toBeNull();
  });

  describe('problems go to the control app and never change the screen', () => {
    it('an unknown template', async () => {
      control.take('full', { id: 'x', template: 'no-such', data: {} });
      await flush();
      expect(logs.join('\n')).toMatch(/Unknown template "no-such"/);
      expect(app.stage.state().full).toBeNull();
    });
    it('data the template cannot draw, leaving what was on air', async () => {
      control.take('full', finalScore());
      await flush();
      control.take('full', { id: 'bad', template: 'final-score', data: { status: 'nope' } });
      await flush();
      expect(logs.join('\n')).toMatch(/Data for "final-score" is not valid/);
      expect(app.stage.state().full).toBe('final-1');
      expect(text('home-score')).toBe('78');
    });
    it('a template on the wrong layer', async () => {
      control.take('bug', lower('Sam Rivera'));
      await flush();
      expect(logs.join('\n')).toMatch(/belongs on the lower layer, not bug/);
      expect(app.stage.state().bug).toBeNull();
    });
    it('an update for something that is not on air, or with bad data', async () => {
      control.update('full', 'final-1', finalScore().data);
      await flush();
      control.take('full', finalScore());
      await flush();
      control.update('full', 'final-1', { status: 'nope' });
      await flush();
      expect(logs.filter((l) => l.startsWith('error'))).toHaveLength(2);
      expect(text('home-score')).toBe('78');
    });
    it('a warning from a template, such as a team with no colors', async () => {
      const g = finalScore();
      control.take('full', g);
      await flush();
      expect(logs.some((l) => l.includes('no team colors'))).toBe(true);
    });
  });

  it('redraws what is on air, without animating, when the output reloads', async () => {
    control.take('full', finalScore());
    control.take('lower', lower('Sam Rivera', 'Play-by-play'));
    await flush();
    app.dispose();
    host.innerHTML = '';

    // A second output joins later and asks what is on air.
    const hub2 = createMemoryHub();
    const control2 = createControlLink({ transport: hub2.connect() });
    control2.take('full', finalScore());
    control2.take('lower', lower('Sam Rivera', 'Play-by-play'));
    app = startOutput({
      host,
      transport: hub2.connect(),
      templates,
      readTokens: () => ({ panel: '#1f2328', backdrop: '#16191d' }),
    });
    await flush();
    expect(app.stage.state().full).toBe('final-1');
    expect(app.stage.state().lower).toBe('lower-name');
    expect(text('home-score')).toBe('78');
    expect(host.querySelector('.xp-t-final-score')?.classList.contains('xp-enter')).toBe(false);
    control2.dispose();
  });

  it('keeps the chosen output mode', () => {
    const el = document.createElement('div');
    document.body.append(el);
    const other = startOutput({
      host: el,
      transport: createMemoryHub().connect(),
      templates,
      mode: 'green',
    });
    expect(el.querySelector('.xp-stage')?.getAttribute('data-mode')).toBe('green');
    other.dispose();
  });
});
