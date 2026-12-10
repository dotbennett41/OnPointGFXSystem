import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import {
  drawHeadline,
  drawPlate,
  drawTeamColor,
  fitHeadline,
  setBackground,
} from '../shared/parts.ts';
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
    const dateEl = slot(root, 'date');
    const timeEl = slot(root, 'time');
    const venueEl = slot(root, 'venue');
    const tvEl = slot(root, 'tv');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const parts = (s: SideName) => ({
      block: slot(root, `${s}-block`),
      rows: slot(root, `${s}-rows`),
      plate: { logo: slot<HTMLImageElement>(root, `${s}-logo`), mono: slot(root, `${s}-mono`) },
      name: slot(root, `${s}-name`),
      record: slot(root, `${s}-record`),
    });
    const sides = { away: parts('away'), home: parts('home') };

    const drawSide = (s: SideName, side: MatchupSide) => {
      const p = sides[s];
      drawTeamColor(root, s, side.team, ctx);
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
      setBackground(root, next.sport);
      current = next;
      drawSide('away', next.away);
      drawSide('home', next.home);
      // Each team's pane shows its own value for every comparison, under the same label.
      for (const s of ['away', 'home'] as const) {
        sides[s].rows.replaceChildren(
          ...next.rows.map((row) => {
            const node = document.createElement('div');
            node.className = 'mp-row';
            node.append(cell('mp-value', row[s]), cell('mp-label', row.label));
            return node;
          }),
        );
        sides[s].rows.hidden = next.rows.length === 0;
      }
      dateEl.textContent = next.date;
      setOptionalText(timeEl, next.time);
      setOptionalText(venueEl, next.venue);
      setOptionalText(tvEl, next.tv);
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitHeadline(headlineEl, current.headline, ctx);
        const nameMax = parseFloat(getComputedStyle(root).getPropertyValue('--mp-name-size')) || 92;
        for (const s of ['away', 'home'] as const) {
          const { team } = current[s];
          // A long school name shrinks, then becomes its short name, then its abbreviation.
          fitSlot(
            sides[s].name,
            [team.name, ...(team.shortName ? [team.shortName] : []), team.abbrev],
            { maxPx: nameMax, minPx: 44, maxLines: 2 },
            ctx.log,
            'Team name',
          );
        }
        for (const s of ['away', 'home'] as const) {
          sides[s].rows.querySelectorAll<HTMLElement>('.mp-value').forEach((el) => {
            const text = el.textContent ?? '';
            fitSlot(
              el,
              [text],
              {
                maxPx: parseFloat(getComputedStyle(root).getPropertyValue('--mp-value-size')) || 70,
                minPx: 28,
              },
              ctx.log,
              'Value',
            );
          });
        }
        // The place may take several lines in the narrow pane; the date and time only shrink.
        fitSlot(dateEl, [current.date], { maxPx: 24, minPx: 16, maxLines: 2 }, ctx.log, 'Date');
        for (const [el, text] of [
          [timeEl, current.time],
          [venueEl, current.venue],
          [tvEl, current.tv],
        ] as const) {
          if (text) fitSlot(el, [text], { maxPx: 24, minPx: 16, maxLines: 3 }, ctx.log, 'Detail');
        }
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
