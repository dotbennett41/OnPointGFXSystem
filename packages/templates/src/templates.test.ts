// @vitest-environment happy-dom
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { allCases } from './cases.ts';
import { teams } from './case-data.ts';
import { TemplateManifest } from './contract.ts';
import { lintTemplateCss, lintTemplateHtml } from './lint.ts';
import { templates } from './index.ts';
import { FinalScoreData } from './final-score/data.ts';
import { finalScore } from './final-score/index.ts';
import { nameFromInput } from './lower-third-name/from-schema.ts';
import { lowerThirdName } from './lower-third-name/index.ts';
import { fitSlot, shortPerson } from './dom.ts';
import { TEMPLATE_SLOTS, slotIdsInHtml } from './slots.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const folders = readdirSync(here, { withFileTypes: true })
  .filter((d) => d.isDirectory() && d.name !== 'shared')
  .map((d) => d.name);

function mount(id: string, data: unknown) {
  const template = templates[id];
  if (!template) throw new Error(`No template ${id}`);
  const logs: string[] = [];
  const parsed = (template.schema as unknown as { parse(v: unknown): never }).parse(data);
  const instance = (
    template.mount as unknown as (
      d: unknown,
      c: unknown,
    ) => { element: HTMLElement; update(d: unknown): void }
  )(parsed, {
    panel: '#1f2328',
    backdrop: '#16191d',
    log: (_level: string, message: string) => logs.push(message),
  });
  document.body.append(instance.element);
  return { ...instance, logs };
}
const text = (root: HTMLElement, slot: string) =>
  root.querySelector(`[data-slot="${slot}"]`)?.textContent ?? '';
const slotEl = (root: HTMLElement, slot: string) =>
  root.querySelector<HTMLElement>(`[data-slot="${slot}"]`);

describe('every template folder', () => {
  it('is registered, and its manifest id is its folder name', () => {
    expect(Object.keys(TEMPLATE_SLOTS).sort()).toEqual([...folders].sort());
    expect(folders.sort()).toEqual([
      'around-the-conference',
      'corner-bug',
      'final-score',
      'full-screen-text',
      'head-to-head',
      'lower-third-name',
      'lower-third-topic',
      'matchup-preview',
      'player-card',
      'standings',
      'stat-leaders',
      'upcoming-schedule',
    ]);
    for (const folder of folders) expect(templates[folder]?.manifest.id).toBe(folder);
  });
  for (const folder of folders) {
    describe(folder, () => {
      const read = (file: string) => readFileSync(path.join(here, folder, file), 'utf8');
      it('has a valid manifest', () => {
        const manifest = TemplateManifest.parse(JSON.parse(read('manifest.json')));
        // Each optional field has a written fallback.
        expect(manifest.fallbacks.length).toBeGreaterThanOrEqual(1);
      });
      it('passes the theme lint', () => {
        expect(lintTemplateCss(read('template.css'), `${folder}/template.css`)).toEqual([]);
        expect(lintTemplateHtml(read('template.html'), `${folder}/template.html`)).toEqual([]);
      });
      it('declares the pieces a producer can click, and the HTML marks exactly those', () => {
        const declared = (TEMPLATE_SLOTS[folder] ?? []).map((slot) => slot.id);
        expect(declared.length).toBeGreaterThanOrEqual(1);
        expect(new Set(declared).size).toBe(declared.length);
        expect(slotIdsInHtml(read('template.html')).sort()).toEqual([...declared].sort());
        // Text pieces name a field the item can hold, and Hide names a real optional field.
        const manifest = TemplateManifest.parse(JSON.parse(read('manifest.json')));
        for (const slot of TEMPLATE_SLOTS[folder] ?? []) {
          if (slot.kind === 'text')
            expect(manifest.editable.map((f) => f.field)).toContain(slot.field);
          if (slot.hides) expect(manifest.optional).toContain(slot.hides);
        }
      });
      it('draws every declared piece on the page', () => {
        const probe = allCases.find((c) => c.template === folder);
        const { element } = mount(folder, probe!.data);
        for (const slot of TEMPLATE_SLOTS[folder] ?? [])
          expect(element.querySelector(`[data-xp-slot="${slot.id}"]`)).not.toBeNull();
        element.remove();
      });
      it('uses no pure chroma green anywhere in its files', () => {
        for (const file of ['template.css', 'template.html'])
          expect(read(file).toLowerCase()).not.toMatch(/#00b140|#0f0\b|#00ff00|lime/);
      });
    });
  }
  it('has unique template numbers', () => {
    const numbers = Object.values(templates).map((t) => t.manifest.number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
});

describe('every edge case', () => {
  for (const c of allCases) {
    it(`${c.template} / ${c.id} parses and mounts`, () => {
      const { element } = mount(c.template, c.data);
      expect(element.isConnected).toBe(true);
      element.remove();
    });
  }
});

describe('final score', () => {
  const find = (id: string) => {
    const found = allCases.find((c) => c.id === id);
    if (!found) throw new Error(id);
    return found.data;
  };

  it('draws both teams, the scores and the status', () => {
    const { element } = mount('final-score', find('full'));
    expect(text(element, 'away-name')).toBe('Liberty');
    expect(text(element, 'home-name')).toBe('Western Kentucky');
    expect(text(element, 'away-score')).toBe('71');
    expect(text(element, 'home-score')).toBe('78');
    expect(text(element, 'status')).toBe('FINAL');
    expect(text(element, 'home-record')).toBe('6-3');
  });

  it('marks only the winner, and not a draw', () => {
    const win = mount('final-score', find('full')).element;
    expect(slotEl(win, 'home')?.hasAttribute('data-winner')).toBe(true);
    expect(slotEl(win, 'away')?.hasAttribute('data-winner')).toBe(false);
    const draw = mount('final-score', find('scoreless-draw')).element;
    expect(draw.querySelector('[data-winner]')).toBeNull();
    // A score of 0 is a score, not a missing one.
    expect(text(draw, 'home-score')).toBe('0');
  });

  it('does not draw the headline band when there is no headline', () => {
    const none = mount('final-score', find('full')).element;
    expect(slotEl(none, 'headline-band')?.hidden).toBe(true);
    expect(none.hasAttribute('data-headline')).toBe(false);
    const some = mount('final-score', find('headline')).element;
    expect(slotEl(some, 'headline-band')?.hidden).toBe(false);
    expect(text(some, 'headline')).toBe('Week 6 results');
    expect(some.hasAttribute('data-headline')).toBe(true);
  });

  it('treats a blank headline as none', () => {
    const data = { ...(find('full') as object), headline: '   ' };
    expect(FinalScoreData.parse(data).headline).toBeNull();
  });

  it('uses the abbreviation in the plate when a team has no logo', () => {
    const { element, logs } = mount('final-score', find('no-logo-no-record'));
    expect(slotEl(element, 'home-logo')?.hidden).toBe(true);
    expect(slotEl(element, 'home-mono')?.hidden).toBe(false);
    expect(text(element, 'home-mono')).toBe('MOST');
    // A team with no record draws no record, and says nothing about it. Missing colors are a
    // data gap worth a line in the log, and the block is neutral.
    expect(slotEl(element, 'home-record')?.hidden).toBe(true);
    expect(logs).toEqual([
      'Missouri State: home: no team colors in the data, so a neutral block is used',
    ]);
    expect(element.style.getPropertyValue('--home-color')).toBe('var(--neutral)');
  });

  it('draws no scores for a game that was not played', () => {
    for (const id of ['scheduled', 'postponed', 'canceled-with-headline']) {
      const { element } = mount('final-score', find(id));
      expect(element.hasAttribute('data-noscore')).toBe(true);
      expect(text(element, 'home-score')).toBe('');
      expect(slotEl(element, 'line')?.hidden).toBe(true);
      expect(element.querySelector('[data-winner]')).toBeNull();
    }
    expect(text(mount('final-score', find('postponed')).element, 'status')).toBe('POSTPONED');
  });

  it('draws a line score with one column per period and a total', () => {
    const { element } = mount('final-score', find('extra-innings-with-headline'));
    const line = slotEl(element, 'line') as HTMLTableElement;
    expect(line.hidden).toBe(false);
    // A header row, twelve innings and a total, down the narrow middle pane.
    expect(line.rows.length).toBe(14);
    expect(line.rows[0]?.cells.length).toBe(3);
    expect(line.rows[0]?.cells[2]?.textContent).toBe('WKU');
    expect(line.rows[13]?.cells[0]?.textContent).toBe('T');
    expect(line.rows[13]?.cells[2]?.textContent).toBe('7');
    expect(text(element, 'status')).toBe('FINAL/12');
  });

  it('shows the last fourteen periods of a very long game, and says so', () => {
    const base = find('full') as {
      lineScore: { labels: string[]; away: number[]; home: number[] };
    };
    const n = 20;
    const data = {
      ...base,
      lineScore: {
        labels: Array.from({ length: n }, (_, i) => String(i + 1)),
        away: Array(n).fill(0),
        home: Array(n).fill(0),
      },
    };
    const { element, logs } = mount('final-score', data);
    // A header row, fourteen periods and a total.
    expect((slotEl(element, 'line') as HTMLTableElement).rows.length).toBe(16);
    expect(logs.some((m) => m.includes('last 14'))).toBe(true);
  });

  it('skips a line score whose columns do not match, and logs it', () => {
    const base = find('full') as {
      lineScore: { labels: string[]; away: number[]; home: number[] };
    };
    const data = { ...base, lineScore: { ...base.lineScore, away: [1] } };
    const { element, logs } = mount('final-score', data);
    expect(slotEl(element, 'line')?.hidden).toBe(true);
    expect(logs.some((m) => m.includes('do not match'))).toBe(true);
  });

  it('redraws in place on update, keeping the same element', () => {
    const inst = mount('final-score', find('in-progress'));
    const before = inst.element;
    expect(text(before, 'status')).toBe('IN PROGRESS');
    inst.update(FinalScoreData.parse(find('full')));
    expect(inst.element).toBe(before);
    expect(text(before, 'status')).toBe('FINAL');
    expect(text(before, 'home-score')).toBe('78');
    expect(before.querySelector('[data-winner]')).not.toBeNull();
  });

  it('rejects data a template cannot draw', () => {
    const bad = { ...(find('full') as object), home: { name: '' } };
    expect(FinalScoreData.safeParse(bad).success).toBe(false);
    expect(FinalScoreData.safeParse({ ...(find('full') as object), status: 'nope' }).success).toBe(
      false,
    );
  });

  it('keeps its manifest and schema in step', () => {
    const named = finalScore.manifest.required;
    const shape = Object.keys(FinalScoreData.shape);
    for (const field of named) expect(shape).toContain(field);
  });
});

describe('lower third: name', () => {
  it('draws a title when given, and no title bar when not', () => {
    const both = mount('lower-third-name', { name: 'Sam Rivera', title: 'Play-by-play' }).element;
    expect(text(both, 'name')).toBe('Sam Rivera');
    expect(slotEl(both, 'title')?.hidden).toBe(false);
    const alone = mount('lower-third-name', { name: 'Sam Rivera', title: '   ' }).element;
    expect(slotEl(alone, 'title')?.hidden).toBe(true);
  });
  it('rejects an empty name', () => {
    expect(lowerThirdName.schema.safeParse({ name: '  ', title: null }).success).toBe(false);
  });
  it('trims the name', () => {
    expect(lowerThirdName.schema.parse({ name: '  Sam Rivera ' }).name).toBe('Sam Rivera');
  });
  it('draws the team color and logo with a team, and a plain panel without one', () => {
    const panel = (el: HTMLElement) => slotEl(el, 'name')!.parentElement!;
    const withTeam = mount(
      'lower-third-name',
      nameFromInput({ name: 'Sam Rivera', team: teams['wku'] }),
    );
    expect(panel(withTeam.element).style.getPropertyValue('--pane-color')).toBe('#c8102e');
    expect(withTeam.element.hasAttribute('data-noteam')).toBe(false);
    withTeam.update(lowerThirdName.schema.parse({ name: 'Sam Rivera' }));
    expect(panel(withTeam.element).style.getPropertyValue('--pane-color')).toBe('');
    expect(withTeam.element.hasAttribute('data-noteam')).toBe(true);
  });
});

describe('helpers', () => {
  it('shortPerson makes initial and surname, and leaves one word alone', () => {
    expect(shortPerson('Bartholomew Featherstone')).toBe('B. Featherstone');
    expect(shortPerson('Mary Jo Smith')).toBe('M. Jo Smith');
    expect(shortPerson('Cher')).toBe('Cher');
  });
  it('fitSlot reports through the log when the text is wider than the box and nothing fits', () => {
    // happy-dom does no layout, so only the shape of the call is checked here. The real
    // overflow checks run in the browser layout tests.
    const el = document.createElement('div');
    document.body.append(el);
    const logs: string[] = [];
    fitSlot(el, ['x'], { maxPx: 40, minPx: 20 }, (_l, m) => logs.push(m), 'Label');
    expect(el.textContent).toBe('x');
  });
});
