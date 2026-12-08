// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { measureSlots } from './slot-rects.ts';

const box = (el: Element, left: number, top: number, width: number, height: number) => {
  (el as HTMLElement).getBoundingClientRect = () =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
};

describe('measureSlots', () => {
  it('reports each marked piece as fractions of the frame', () => {
    document.body.innerHTML = `<div id="r">
      <div data-xp-slot="left-player"></div><div data-xp-slot="right-player"></div>
      <div data-xp-slot="headline"></div><div hidden><span data-xp-slot="team"></span></div>
      <div data-xp-slot="outside"></div></div>`;
    const r = document.getElementById('r')!;
    const [left, right, headline, , outside] = [...r.querySelectorAll('[data-xp-slot]')];
    box(left!, 0, 100, 400, 200);
    box(right!, 400, 100, 400, 200);
    box(headline!, 0, 0, 0, 0);
    box(outside!, 700, 350, 300, 300);
    const rects = measureSlots(r, { width: 800, height: 400 });
    expect(rects.map((s) => s.id)).toEqual(['left-player', 'right-player', 'outside']);
    expect(rects[0]).toEqual({ id: 'left-player', x: 0, y: 0.25, w: 0.5, h: 0.5 });
    // A piece that runs past the frame is cut to it.
    expect(rects[2]).toMatchObject({ x: 0.875, y: 0.875, w: 0.125, h: 0.125 });
  });

  it('reports nothing for an empty frame', () => {
    document.body.innerHTML = '<div data-xp-slot="a"></div>';
    expect(measureSlots(document.body, { width: 0, height: 0 })).toEqual([]);
  });
});
