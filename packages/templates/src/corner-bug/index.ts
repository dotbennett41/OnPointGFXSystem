import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { CornerBugData } from './data.ts';
import { CornerBugData } from './data.ts';

// Template 1: the show logo, and the segment label beside it when there is one.

export const cornerBug: Template<CornerBugData> = {
  manifest: manifest as Template<CornerBugData>['manifest'],
  schema: CornerBugData as unknown as Template<CornerBugData>['schema'],

  mount(data, ctx): TemplateInstance<CornerBugData> {
    const root = fromHtml(html, 'xp-t-bug');
    const strip = slot(root, 'strip');
    const logo = slot<HTMLImageElement>(root, 'logo');
    const nameEl = slot(root, 'name');
    const labelEl = slot(root, 'label');
    let current = data;

    // The show's name stands in for a logo that is missing or does not load.
    const showName = (on: boolean) => {
      logo.hidden = on;
      nameEl.hidden = !on;
    };

    const draw = (next: CornerBugData) => {
      current = next;
      nameEl.textContent = next.showName;
      setOptionalText(labelEl, next.label, strip);
      if (!next.logo) {
        logo.removeAttribute('src');
        showName(true);
        return;
      }
      showName(false);
      logo.onerror = () => {
        ctx.log('warn', `The show logo did not load: ${next.logo}`);
        showName(true);
      };
      if (logo.getAttribute('src') !== next.logo) logo.src = next.logo;
    };
    draw(data);

    return {
      element: root,
      fit() {
        if (current.label)
          fitSlot(labelEl, [current.label], { maxPx: 34, minPx: 22 }, ctx.log, 'Label');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
