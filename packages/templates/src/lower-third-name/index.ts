import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, shortPerson, slot } from '../dom.ts';
import { drawPlate, drawTeamColor, wrapText } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { LowerThirdNameData } from './data.ts';
import { LowerThirdNameData } from './data.ts';

// Template 2: a name and an optional title or role, typed by the producer.

export const lowerThirdName: Template<LowerThirdNameData> = {
  manifest: manifest as Template<LowerThirdNameData>['manifest'],
  schema: LowerThirdNameData as unknown as Template<LowerThirdNameData>['schema'],

  mount(data, ctx): TemplateInstance<LowerThirdNameData> {
    const element = fromHtml(html, 'xp-t-lower-name');
    const nameEl = slot(element, 'name');
    const titleEl = slot(element, 'title');
    const panel = slot(element, 'name').parentElement!;
    const logo = slot<HTMLImageElement>(element, 'team-logo');
    const mono = slot(element, 'team-mono');
    let current = data;

    const draw = (next: LowerThirdNameData) => {
      current = next;
      nameEl.textContent = next.name;
      wrapText(nameEl);
      setOptionalText(titleEl, next.title);
      wrapText(titleEl);
      element.toggleAttribute('data-noteam', next.team === null);
      if (next.team) {
        drawTeamColor(panel, 'pane', next.team, ctx);
        drawPlate({ logo, mono }, next.team, ctx);
      } else {
        // A team picked before and cleared since must not leave its color behind.
        panel.style.removeProperty('--pane-color');
        panel.style.removeProperty('--pane-on-color');
      }
    };
    draw(data);

    return {
      element,
      fit() {
        // A long name shrinks, then becomes initial and surname. A title only shrinks.
        fitSlot(
          nameEl,
          [current.name, shortPerson(current.name)],
          { maxPx: 92, minPx: 36 },
          ctx.log,
          'Name',
        );
        wrapText(nameEl);
        if (current.title) {
          fitSlot(
            titleEl,
            [current.title],
            { maxPx: 40, minPx: 24, maxLines: 2 },
            ctx.log,
            'Title',
          );
          wrapText(titleEl);
        }
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
