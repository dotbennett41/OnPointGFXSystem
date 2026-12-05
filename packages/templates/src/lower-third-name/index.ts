import { z } from 'zod';
import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, shortPerson, slot } from '../dom.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

// Template 2: a name and an optional title or role, typed by the producer.
const text = z.string().transform((s) => s.trim());
export const LowerThirdNameData = z.object({
  name: text.pipe(z.string().min(1)),
  title: text
    .nullable()
    .default(null)
    .transform((s) => (s ? s : null)),
});
export type LowerThirdNameData = z.infer<typeof LowerThirdNameData>;

export const lowerThirdName: Template<LowerThirdNameData> = {
  manifest: manifest as Template<LowerThirdNameData>['manifest'],
  schema: LowerThirdNameData as unknown as Template<LowerThirdNameData>['schema'],

  mount(data, ctx): TemplateInstance<LowerThirdNameData> {
    const element = fromHtml(html, 'xp-t-lower-name');
    const nameEl = slot(element, 'name');
    const titleEl = slot(element, 'title');
    let current = data;

    const draw = (next: LowerThirdNameData) => {
      current = next;
      nameEl.textContent = next.name;
      setOptionalText(titleEl, next.title);
    };
    draw(data);

    return {
      element,
      fit() {
        // A long name shrinks, then becomes initial and surname. A title only shrinks.
        fitSlot(
          nameEl,
          [current.name, shortPerson(current.name)],
          { maxPx: 80, minPx: 44 },
          ctx.log,
          'Name',
        );
        if (current.title)
          fitSlot(titleEl, [current.title], { maxPx: 38, minPx: 24 }, ctx.log, 'Title');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
