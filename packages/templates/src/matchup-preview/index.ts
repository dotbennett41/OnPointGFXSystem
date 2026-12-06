import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, slot } from '../dom.ts';
import { drawHeadline, drawPlate, drawTeamColor, fitHeadline } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { MatchupData } from './data.ts';
import { MatchupData, type MatchupSide } from './data.ts';

// Template 8: two teams about to play, with records, comparisons, and the date and place.

type SideName = 'away' | 'home';

export const matchupPreview: Template<MatchupData> = {
  manifest: manifest as Template<MatchupData>['manifest'],
  schema: MatchupData as unknown as Template<MatchupData>['schema'],

  mount(data, ctx: MountContext): TemplateInstance<MatchupData> {
    const root = fromHtml(html, 'xp-t-matchup');
    const rowsEl = slot(root, 'rows');
    const whenEl = slot(root, 'when');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const parts = (s: SideName) => ({
      block: slot(root, `${s}-block`),
      plate: { logo: slot<HTMLImageElement>(root, `${s}-logo`), mono: slot(root, `${s}-mono`) },
      name: slot(root, `${s}-name`),
      record: slot(root, `${s}-record`),
    });
    const sides = { away: parts('away'), home: parts('home') };

    const drawSide = (s: SideName, side: MatchupSide) => {
      const p = sides[s];
      drawTeamColor(p.block, 'team', side.team, ctx);
      drawPlate(p.plate, side.team, ctx);
      p.name.textContent = side.team.name;
      p.record.textContent = side.record ?? '';
      p.record.hidden = side.record === null;
    };

    const cell = (className: string, text: string) => {
      const node = document.createElement('div');
      node.className = className;
      node.textContent = text;
      return node;
    };

    function draw(next: MatchupData) {
      current = next;
      drawSide('away', next.away);
      drawSide('home', next.home);
      rowsEl.replaceChildren(
        ...next.rows.map((row) => {
          const node = document.createElement('div');
          node.className = 'mp-row';
          node.append(
            cell('mp-value', row.away),
            cell('mp-label', row.label),
            cell('mp-value', row.home),
          );
          return node;
        }),
      );
      rowsEl.hidden = next.rows.length === 0;
      whenEl.textContent = [next.date, next.time, next.venue, next.tv].filter(Boolean).join(' · ');
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitHeadline(headlineEl, current.headline, ctx);
        for (const s of ['away', 'home'] as const) {
          const { team } = current[s];
          // A long school name shrinks, then becomes its short name, then its abbreviation.
          fitSlot(
            sides[s].name,
            [team.name, ...(team.shortName ? [team.shortName] : []), team.abbrev],
            { maxPx: 76, minPx: 44 },
            ctx.log,
            'Team name',
          );
        }
        rowsEl.querySelectorAll<HTMLElement>('.mp-value').forEach((el) => {
          const text = el.textContent ?? '';
          fitSlot(
            el,
            [text],
            { maxPx: parseFloat(getComputedStyle(el).fontSize) || 56, minPx: 28 },
            ctx.log,
            'Value',
          );
        });
        fitSlot(whenEl, [whenEl.textContent ?? ''], { maxPx: 44, minPx: 26 }, ctx.log, 'Date line');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
