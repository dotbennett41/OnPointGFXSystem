import { readFileSync } from 'node:fs';
import type { Graphic, LayerName } from '@extra-point/messaging';
import { MotionConfig, resolveMotion } from '@extra-point/stage/src/motion.ts';
import { describe, expect, it } from 'vitest';
import { newBlank, newItem, type RundownItem } from './item.ts';
import { chipText, choicesFor, describeAuto, neighborsOf, type Neighbor } from './motion-choice.ts';
import type { ResolvedItem } from './resolve.ts';

const theme = JSON.parse(readFileSync('themes/extra-point/theme.json', 'utf8')) as {
  motion: unknown;
};
const motion = resolveMotion(MotionConfig.parse(theme.motion));
const near = (template: string, title: string, extra: Partial<Graphic> = {}): Neighbor => ({
  title,
  graphic: { id: title, template, data: {}, ...extra },
});
const alone = { before: null, after: null };

describe('what Auto does', () => {
  it('names the theme’s own way in and out when nothing is next to it', () => {
    expect(describeAuto(motion, 'full', { template: 'standings' }, alone)).toEqual({
      enter: 'Open from the middle',
      exit: 'Close to the middle',
      notes: [],
    });
  });

  it('names lower-third moves too', () => {
    const text = describeAuto(motion, 'lower', { template: 'lower-third-name' }, alone)!;
    expect([text.enter, text.exit]).toEqual(['Block, then bar', 'Bar, then block']);
  });

  it('says a back-to-back graphic pushes the last one off', () => {
    const text = describeAuto(
      motion,
      'full',
      { template: 'standings' },
      { before: near('final-score', 'WKU 80, UAB 71'), after: null },
    )!;
    expect(text.enter).toBe('Push up');
    expect(text.exit).toBe('Close to the middle');
    expect(text.notes).toEqual(['Follows WKU 80, UAB 71 with no Blank between: Push up.']);
  });

  it('follows the theme’s pair rule: preview closes, head to head opens', () => {
    const text = describeAuto(
      motion,
      'full',
      { template: 'head-to-head' },
      { before: near('matchup-preview', 'UAB at WKU'), after: null },
    )!;
    expect(text.enter).toBe('Open from the middle');
    expect(text.notes[0]).toContain('that leaves first (Close to the middle)');
  });

  it('a choice changes the sentence but not what Auto is called', () => {
    const item = { template: 'standings', motion: { enter: 'in-drop' } };
    const text = describeAuto(motion, 'full', item, {
      before: near('final-score', 'Final'),
      after: null,
    })!;
    expect(text.enter).toBe('Open from the middle');
    expect(text.notes[0]).toContain('then this comes in (Drop, pane by pane)');
  });

  it('waits for the preview, and says Fade for a theme with no motion', () => {
    const item = { template: 'standings' };
    expect(describeAuto(undefined, 'full', item, alone)).toBeNull();
    expect(describeAuto(null, 'full', item, alone)?.enter).toBe('Fade');
  });

  it('a lower third is offered lower-third moves, and an old full-screen choice reads as Auto', () => {
    expect(choicesFor('lower').enter.every((c) => c.id.startsWith('lt-'))).toBe(true);
    expect(chipText({ motion: { enter: 'in-drop' } }, 'lower')).toBe('Auto');
    expect(chipText({ motion: { enter: 'lt-rise' } }, 'lower')).toBe('In: Rise');
  });
});

describe('what an item meets in the rundown', () => {
  const layers: Record<string, LayerName> = {
    standings: 'full',
    'final-score': 'full',
    'lower-third-name': 'lower',
    'corner-bug': 'bug',
  };
  const setup = (...kinds: string[]) => {
    const items: RundownItem[] = kinds.map((kind, i) =>
      kind === 'blank' ? newBlank(`${i}`) : newItem(`${i}`, kind.replace('!', ''), null),
    );
    const resolved = new Map(
      items.map((item, i) => [
        item.id,
        {
          title: item.template,
          layer: layers[item.template] ?? null,
          graphic:
            kinds[i]!.endsWith('!') || !layers[item.template]
              ? null
              : { id: item.id, template: item.template, data: {} },
        } as unknown as ResolvedItem,
      ]),
    );
    return (at: number) => {
      const { before, after } = neighborsOf(items, resolved, `${at}`);
      return [before?.graphic.id ?? null, after?.graphic.id ?? null];
    };
  };

  it('a Blank on either side means it meets nothing', () => {
    expect(setup('final-score', 'blank', 'standings', 'blank', 'final-score')(2)).toEqual([
      null,
      null,
    ]);
  });
  it('finds the graphics on both sides, past the bug, a lower third and a blocked item', () => {
    const at = setup(
      'final-score',
      'corner-bug',
      'lower-third-name',
      'standings',
      'standings!',
      'final-score',
    );
    expect(at(3)).toEqual(['0', '5']);
  });
  it('a full-screen graphic takes a lower third off, so lower thirds do not meet across it', () => {
    expect(setup('lower-third-name', 'standings', 'lower-third-name')(2)).toEqual([null, null]);
  });
});
