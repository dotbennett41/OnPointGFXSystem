import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawPlate, drawTeamColor } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { HeadToHeadData } from './data.ts';
import { HeadToHeadData, type H2HSide } from './data.ts';

// Template 12: two players, the stats they share, and the better value picked out.

type SideName = 'left' | 'right';

export const headToHead: Template<HeadToHeadData> = {
  manifest: manifest as Template<HeadToHeadData>['manifest'],
  schema: HeadToHeadData as unknown as Template<HeadToHeadData>['schema'],

  mount(data, ctx: MountContext): TemplateInstance<HeadToHeadData> {
    const root = fromHtml(html, 'xp-t-h2h');
    const rowsEl = slot(root, 'rows');
    let current = data;

    // The slots of one side, found by the side's prefix.
    const parts = (s: SideName) => {
      const get = (name: string) => slot(root, `${s}-${name}`);
      return {
        name: get('name'),
        photo: get('photo'),
        photoParts: {
          box: get('photo'),
          img: slot<HTMLImageElement>(root, `${s}-photo-img`),
          number: get('photo-number'),
          logo: slot<HTMLImageElement>(root, `${s}-photo-logo`),
          mono: get('photo-mono'),
        },
        teamPlate: {
          logo: slot<HTMLImageElement>(root, `${s}-team-logo`),
          mono: get('team-mono'),
        },
        teamName: get('team-name'),
        meta: get('meta'),
        caption: get('caption'),
        detail: get('detail'),
      };
    };
    const sides = { left: parts('left'), right: parts('right') };

    const drawSide = (s: SideName, side: H2HSide) => {
      const p = sides[s];
      const { player } = side;
      drawTeamColor(p.photo, 'photo', player.team, ctx);
      drawPhoto(p.photoParts, player, ctx);
      drawPlate(p.teamPlate, player.team, ctx);
      p.teamName.textContent = player.team.name;
      p.name.textContent = player.name;
      setOptionalText(
        p.meta,
        [player.number ? `#${player.number}` : null, player.position, player.classYear]
          .filter(Boolean)
          .join(' · '),
      );
      p.caption.textContent = side.caption;
      setOptionalText(p.detail, side.detail);
    };

    const el = (className: string, text: string): HTMLElement => {
      const node = document.createElement('div');
      node.className = className;
      node.textContent = text;
      return node;
    };

    const draw = (next: HeadToHeadData) => {
      current = next;
      drawSide('left', next.left);
      drawSide('right', next.right);
      root.dataset['rows'] = String(next.rows.length);
      rowsEl.replaceChildren(
        ...next.rows.map((row) => {
          const node = document.createElement('div');
          node.className = 'h2h-row';
          const left = el('h2h-value', row.left);
          const right = el('h2h-value', row.right);
          if (row.better === 'left') left.dataset['better'] = '';
          if (row.better === 'right') right.dataset['better'] = '';
          node.append(left, el('h2h-label', row.label), right);
          return node;
        }),
      );
    };
    draw(data);

    return {
      element: root,
      fit() {
        for (const s of ['left', 'right'] as const) {
          const { player, caption } = current[s];
          const p = sides[s];
          // A long name shrinks, then becomes initial and surname. The caption only shrinks.
          fitSlot(
            p.name,
            [player.name, ...(player.shortName ? [player.shortName] : [])],
            { maxPx: 88, minPx: 44 },
            ctx.log,
            'Name',
          );
          fitSlot(p.caption, [caption], { maxPx: 34, minPx: 22 }, ctx.log, 'Caption');
        }
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
