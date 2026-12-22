// @vitest-environment happy-dom
import type { Graphic } from '@extra-point/messaging';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { playMotion } from './play.ts';

const g = (id: string): Graphic => ({ id, template: 'standings', data: {} });
let calls: string[];
const control = {
  take: (_: string, graphic: Graphic) => (calls.push(`take ${graphic.id}`), true),
  clear: (layer: string) => (calls.push(`clear ${layer}`), true),
};
beforeEach(() => {
  calls = [];
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('playing a graphic’s motion', () => {
  it('comes in, then goes out, on its own', async () => {
    const run = playMotion(
      control,
      document.createElement('div'),
      { layer: 'full', graphic: g('a'), before: null, after: null },
      () => false,
    );
    await vi.runAllTimersAsync();
    await run;
    expect(calls).toEqual(['take a', 'clear full']);
  });

  it('gives way to the next graphic when there is one', async () => {
    const run = playMotion(
      control,
      document.createElement('div'),
      { layer: 'full', graphic: g('a'), before: g('b'), after: g('c') },
      () => false,
    );
    expect(calls).toEqual([]);
    await vi.runAllTimersAsync();
    await run;
    expect(calls).toEqual(['take a', 'take c']);
  });

  it('stops as soon as something newer is asked for', async () => {
    let stopped = false;
    const run = playMotion(
      control,
      document.createElement('div'),
      { layer: 'full', graphic: g('a'), before: null, after: g('c') },
      () => stopped,
    );
    stopped = true;
    await vi.runAllTimersAsync();
    await run;
    expect(calls).toEqual(['take a']);
  });

  it('ends even if an animation never does', async () => {
    const host = document.createElement('div');
    const stuck = { playState: 'running', effect: { getTiming: () => ({ iterations: 1 }) } };
    (host as unknown as { getAnimations: () => unknown[] }).getAnimations = () => [stuck];
    const run = playMotion(
      control,
      host,
      { layer: 'lower', graphic: g('a'), before: null, after: null },
      () => false,
    );
    await vi.runAllTimersAsync();
    await run;
    expect(calls).toEqual(['take a', 'clear lower']);
  });
});
