// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { teams } from '../case-data.ts';
import { player } from '../player-card/cases.ts';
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

  it('draws the attribution only when there is one, and the tab for a quote or a stat', () => {
    const note = mount({ kind: 'note', text: 'x' }).element;
    expect(slot(note, 'attribution').hidden).toBe(true);
    expect(slot(note, 'kind').hidden).toBe(true);
    const quote = mount({ kind: 'quote', text: 'x', attribution: 'Coach' }).element;
    expect(slot(quote, 'attribution').hidden).toBe(false);
    expect(slot(quote, 'attribution').textContent).toBe('Coach');
    expect(slot(quote, 'kind').textContent).toBe('Quote');
    expect(slot(mount({ kind: 'stat', text: '17-3' }).element, 'kind').textContent).toBe('Stat');
  });

  it('gives the team pane its color, and a slim neutral bar without a team', () => {
    const instance = mount({ kind: 'quote', text: 'x', team: teams['wku'] });
    const side = instance.element.querySelector<HTMLElement>('.ft-side')!;
    expect(side.style.getPropertyValue('--pane-color')).toBe('#c8102e');
    expect(instance.element.hasAttribute('data-noteam')).toBe(false);
    instance.update(FullScreenTextData.parse(textFromInput({ kind: 'note', text: 'y' })));
    expect(side.style.getPropertyValue('--pane-color')).toBe('');
    expect(instance.element.hasAttribute('data-noteam')).toBe(true);
    expect(instance.element.dataset['kind']).toBe('note');
    expect(slot(instance.element, 'text').textContent).toBe('y');
  });

  describe('with a player', () => {
    const who = { player: player(), team: teams['wku']! };

    it('takes the team from the player, and the name is the attribution unless one was typed', () => {
      const data = textFromInput({ kind: 'quote', text: 'x', player: who });
      expect(data.player?.name).toBe('Jordan Ellis');
      expect(data.team?.abbrev).toBe('WKU');
      expect(data.attribution).toBe('Jordan Ellis');
      expect(
        textFromInput({ kind: 'quote', text: 'x', player: who, attribution: 'Ellis, Sr.' })
          .attribution,
      ).toBe('Ellis, Sr.');
    });

    it('fills the pane with their photo, and without a player the logo mark is back', () => {
      const instance = mount({ kind: 'quote', text: 'x', player: who });
      const el = instance.element;
      expect(el.hasAttribute('data-player')).toBe(true);
      expect(slot(el, 'photo').hidden).toBe(false);
      expect(slot(el, 'photo').dataset['photo']).toBe('cutout');
      instance.update(
        FullScreenTextData.parse(textFromInput({ kind: 'quote', text: 'x', team: teams['wku'] })),
      );
      expect(el.hasAttribute('data-player')).toBe(false);
      expect(slot(el, 'photo').hidden).toBe(true);
    });

    it('a player with no photo shows the jersey number over the logo', () => {
      const none = player({ headshot: { cutout: null, original: null, source: 'espn' } });
      const el = mount({
        kind: 'quote',
        text: 'x',
        player: { player: none, team: teams['wku']! },
      }).element;
      expect(slot(el, 'photo').dataset['photo']).toBe('none');
      expect(slot(el, 'photo-number').textContent).toBe('12');
    });
  });
});
