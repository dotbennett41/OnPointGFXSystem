// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { teams } from '../case-data.ts';
import { FullScreenTextData } from './data.ts';
import { textFromInput } from './from-schema.ts';
import { fullScreenText } from './index.ts';

const mount = (input: Parameters<typeof textFromInput>[0]) => {
  const instance = fullScreenText.mount(FullScreenTextData.parse(textFromInput(input)), {
    panel: '#1f2328',
    backdrop: '#16191d',
    log: () => {},
  });
  document.body.append(instance.element);
  return instance;
};
const slot = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

describe('full-screen text', () => {
  it('trims text and attribution, and a blank attribution is none', () => {
    const data = textFromInput({ kind: 'quote', text: '  Hello ', attribution: '   ' });
    expect(data.text).toBe('Hello');
    expect(data.attribution).toBeNull();
    expect(data.team).toBeNull();
  });

  it('rejects empty text and an unknown kind', () => {
    expect(fullScreenText.schema.safeParse({ kind: 'quote', text: ' ' }).success).toBe(false);
    expect(fullScreenText.schema.safeParse({ kind: 'poem', text: 'x' }).success).toBe(false);
  });

  it('marks the kind on the root so the CSS can style it', () => {
    for (const kind of ['quote', 'stat', 'note'] as const)
      expect(mount({ kind, text: 'x' }).element.dataset['kind']).toBe(kind);
  });

  it('draws the line under the text only when there is a caption or a team', () => {
    expect(slot(mount({ kind: 'note', text: 'x' }).element, 'by').hidden).toBe(true);
    expect(
      slot(mount({ kind: 'quote', text: 'x', attribution: 'Coach' }).element, 'by').hidden,
    ).toBe(false);
    const teamOnly = mount({ kind: 'stat', text: '17-3', team: teams['wku'] }).element;
    expect(slot(teamOnly, 'by').hidden).toBe(false);
    expect(slot(teamOnly, 'attribution').hidden).toBe(true);
  });

  it('gives the side bar the team color, and removes it again on update', () => {
    const instance = mount({ kind: 'quote', text: 'x', team: teams['wku'] });
    expect(instance.element.style.getPropertyValue('--team-color')).toBe('#c8102e');
    instance.update(FullScreenTextData.parse(textFromInput({ kind: 'note', text: 'y' })));
    expect(instance.element.style.getPropertyValue('--team-color')).toBe('');
    expect(instance.element.dataset['kind']).toBe('note');
    expect(slot(instance.element, 'text').textContent).toBe('y');
  });
});
