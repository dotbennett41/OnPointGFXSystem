import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPlate, drawTeamColor } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { FullScreenTextData } from './data.ts';
import { FullScreenTextData } from './data.ts';

// Template 11: a quote, a stat or a note.

/** How big each kind may be, and how many lines it may take. */
const FIT = {
  quote: { maxPx: 96, minPx: 44, maxLines: 6 },
  note: { maxPx: 80, minPx: 40, maxLines: 8 },
  stat: { maxPx: 300, minPx: 90, maxLines: 2 },
} as const;

export const fullScreenText: Template<FullScreenTextData> = {
  manifest: manifest as Template<FullScreenTextData>['manifest'],
  schema: FullScreenTextData as unknown as Template<FullScreenTextData>['schema'],

  mount(data, ctx): TemplateInstance<FullScreenTextData> {
    const root = fromHtml(html, 'xp-t-text');
    const textEl = slot(root, 'text');
    const by = slot(root, 'by');
    const attributionEl = slot(root, 'attribution');
    const plate = slot(root, 'plate');
    const logo = slot<HTMLImageElement>(root, 'team-logo');
    const mono = slot(root, 'team-mono');
    let current = data;

    const draw = (next: FullScreenTextData) => {
      current = next;
      root.dataset['kind'] = next.kind;
      textEl.textContent = next.text;
      const attribution = setOptionalText(attributionEl, next.attribution);
      plate.hidden = next.team === null;
      if (next.team) {
        drawTeamColor(root, 'team', next.team, ctx);
        drawPlate({ logo, mono }, next.team, ctx);
      } else {
        root.style.removeProperty('--team-color');
        root.style.removeProperty('--team-on-color');
      }
      // The line under the text is drawn when there is a caption or a team to show.
      by.hidden = attribution === null && next.team === null;
    };
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(textEl, [current.text], FIT[current.kind], ctx.log, 'Text');
        if (current.attribution)
          fitSlot(
            attributionEl,
            [current.attribution],
            { maxPx: 44, minPx: 28 },
            ctx.log,
            'Attribution',
          );
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
