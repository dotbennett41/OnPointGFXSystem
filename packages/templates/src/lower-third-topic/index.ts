import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, slot } from '../dom.ts';
import { drawPlate, drawTeamColor } from '../shared/parts.ts';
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
    const plate = slot(root, 'plate');
    const logo = slot<HTMLImageElement>(root, 'team-logo');
    const mono = slot(root, 'team-mono');
    let current = data;

    const draw = (next: LowerThirdTopicData) => {
      current = next;
      topicEl.textContent = next.topic;
      root.toggleAttribute('data-noteam', next.team === null);
      plate.hidden = next.team === null;
      if (next.team) {
        drawTeamColor(root, 'team', next.team, ctx);
        drawPlate({ logo, mono }, next.team, ctx);
      } else {
        // A team picked before and cleared since must not leave its color behind.
        root.style.removeProperty('--team-color');
        root.style.removeProperty('--team-on-color');
      }
    };
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(topicEl, [current.topic], { maxPx: 72, minPx: 40, maxLines: 2 }, ctx.log, 'Topic');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
