import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPlate, drawTeamColor, wrapText } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { LowerThirdTopicData } from './data.ts';
import { LowerThirdTopicData } from './data.ts';

// Template 3: a topic line, with a team's logo and color bar when a team is picked.

export const lowerThirdTopic: Template<LowerThirdTopicData> = {
  manifest: manifest as Template<LowerThirdTopicData>['manifest'],
  schema: LowerThirdTopicData as unknown as Template<LowerThirdTopicData>['schema'],

  mount(data, ctx): TemplateInstance<LowerThirdTopicData> {
    const root = fromHtml(html, 'xp-t-lower-topic');
    const topicEl = slot(root, 'topic');
    const labelEl = slot(root, 'label');
    const plate = slot(root, 'plate');
    const logo = slot<HTMLImageElement>(root, 'team-logo');
    const mono = slot(root, 'team-mono');
    let current = data;

    const draw = (next: LowerThirdTopicData) => {
      current = next;
      topicEl.textContent = next.topic;
      wrapText(topicEl);
      setOptionalText(labelEl, next.label);
      wrapText(labelEl);
      root.toggleAttribute('data-noteam', next.team === null);
      if (next.team) {
        drawTeamColor(plate, 'pane', next.team, ctx);
        drawPlate({ logo, mono }, next.team, ctx);
      } else {
        // A team picked before and cleared since must not leave its color behind.
        plate.style.removeProperty('--pane-color');
        plate.style.removeProperty('--pane-on-color');
      }
    };
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(topicEl, [current.topic], { maxPx: 74, minPx: 36, maxLines: 2 }, ctx.log, 'Topic');
        wrapText(topicEl);
        if (current.label) {
          fitSlot(labelEl, [current.label], { maxPx: 30, minPx: 20 }, ctx.log, 'Label');
          wrapText(labelEl);
        }
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
