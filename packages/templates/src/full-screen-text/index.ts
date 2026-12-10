import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawPlate, drawTeamColor, setBackground } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { FullScreenTextData } from './data.ts';
import { FullScreenTextData } from './data.ts';

// Template 11: a quote, a stat or a note.

/** How big each kind may be, and how many lines it may take. */
const FIT = {
  quote: { maxPx: 100, minPx: 44, maxLines: 6 },
  note: { maxPx: 96, minPx: 40, maxLines: 7 },
  stat: { maxPx: 300, minPx: 90, maxLines: 2 },
} as const;

/** The tab on the team pane. A note has none. */
const KIND_LABEL = { quote: 'Quote', stat: 'Stat', note: '' } as const;

export const fullScreenText: Template<FullScreenTextData> = {
  manifest: manifest as Template<FullScreenTextData>['manifest'],
  schema: FullScreenTextData as unknown as Template<FullScreenTextData>['schema'],

  mount(data, ctx): TemplateInstance<FullScreenTextData> {
    const root = fromHtml(html, 'xp-t-text');
    const textEl = slot(root, 'text');
    const attributionEl = slot(root, 'attribution');
    const kindEl = slot(root, 'kind');
    const side = root.querySelector<HTMLElement>('.ft-side')!;
    const logo = slot<HTMLImageElement>(root, 'team-logo');
    const mono = slot(root, 'team-mono');
    const photo = slot(root, 'photo');
    const photoParts = {
      box: photo,
      img: slot<HTMLImageElement>(root, 'photo-img'),
      number: slot(root, 'photo-number'),
      logo: slot<HTMLImageElement>(root, 'photo-logo'),
      mono: slot(root, 'photo-mono'),
    };
    let current = data;

    const draw = (next: FullScreenTextData) => {
      setBackground(root, next.sport);
      current = next;
      root.dataset['kind'] = next.kind;
      textEl.textContent = next.text;
      setOptionalText(attributionEl, next.attribution);
      setOptionalText(kindEl, KIND_LABEL[next.kind]);
      root.toggleAttribute('data-noteam', next.team === null);
      // A player's photo fills the pane in place of the logo; without one it is the logo as before.
      root.toggleAttribute('data-player', next.player !== null);
      photo.hidden = next.player === null;
      if (next.player) {
        drawTeamColor(side, 'pane', next.player.team, ctx);
        drawPhoto(photoParts, next.player, ctx);
      } else if (next.team) {
        drawTeamColor(side, 'pane', next.team, ctx);
        drawPlate({ logo, mono }, next.team, ctx);
      } else {
        // A team picked before and cleared since must not leave its color behind.
        side.style.removeProperty('--pane-color');
        side.style.removeProperty('--pane-on-color');
      }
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
            { maxPx: 34, minPx: 22, maxLines: 2 },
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
