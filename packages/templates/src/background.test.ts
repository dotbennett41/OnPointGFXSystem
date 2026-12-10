// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { allCases } from './cases.ts';
import { templates } from './index.ts';

// The nine full-screen templates ask the stage for their sport's background (data-bg) and draw no
// backdrop of their own, so the stage's background shows through and persists between graphics.

const FULL = [
  'around-the-conference',
  'final-score',
  'full-screen-text',
  'head-to-head',
  'matchup-preview',
  'player-card',
  'standings',
  'stat-leaders',
  'upcoming-schedule',
];

function mount(name: string, data: unknown) {
  const template = templates[name]!;
  const parsed = (template.schema as unknown as { parse(v: unknown): never }).parse(data);
  const instance = (
    template.mount as unknown as (
      d: unknown,
      c: unknown,
    ) => { element: HTMLElement; update(d: unknown): void }
  )(parsed, { panel: '#1f2328', backdrop: '#16191d', log: () => {} });
  document.body.append(instance.element);
  const schema = template.schema as unknown as { parse(v: unknown): never };
  // update() takes parsed data, as the output page gives it.
  return { element: instance.element, update: (d: unknown) => instance.update(schema.parse(d)) };
}

describe.each(FULL)('%s and the background', (name) => {
  const base = allCases.find((c) => c.template === name)!.data as object;

  it('has no sport, so no background is asked for', () => {
    const { element } = mount(name, base);
    expect(element.dataset['bg']).toBeUndefined();
  });

  it('asks for the sport it is given, and follows an update', () => {
    const { element, update } = mount(name, { ...base, sport: 'mbb' });
    expect(element.dataset['bg']).toBe('mbb');
    update({ ...base, sport: 'wbb' });
    expect(element.dataset['bg']).toBe('wbb');
    update({ ...base, sport: null });
    expect(element.dataset['bg']).toBeUndefined();
  });

  it('draws no backdrop of its own', () => {
    const { element } = mount(name, base);
    expect(element.querySelector('[class*="-backdrop"]')).toBeNull();
    expect(element.querySelector('[data-bleed]')).toBeNull();
  });

  it('refuses a sport the system does not have', () => {
    const template = templates[name]!;
    expect(
      (template.schema as unknown as { safeParse(v: unknown): { success: boolean } }).safeParse({
        ...base,
        sport: 'curling',
      }).success,
    ).toBe(false);
  });
});

describe('the other templates', () => {
  it('ask for no background: they float over the video', () => {
    for (const name of ['lower-third-name', 'lower-third-topic', 'corner-bug']) {
      const data = allCases.find((c) => c.template === name)!.data;
      expect(mount(name, data).element.dataset['bg']).toBeUndefined();
    }
  });
});
