import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawTeamColor, setBackground, splitName } from '../shared/parts.ts';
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
    const titleEl = slot(root, 'title');
    const subEl = slot(root, 'sub');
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
        first: get('first'),
        caption: get('caption'),
      };
    };
    const sides = { left: parts('left'), right: parts('right') };

    const drawSide = (s: SideName, side: H2HSide) => {
      const p = sides[s];
      const { player } = side;
      drawTeamColor(p.photo, 'photo', player.team, ctx);
      drawPhoto(p.photoParts, player, ctx, { numberOverCutout: true });
      const { first, last } = splitName(player.name);
      // A small first name and position over the surname.
      setOptionalText(p.first, [first, player.position].filter(Boolean).join(' · '));
      p.name.textContent = last;
    };

    /** The two sides share one caption when they match, and it goes in the title block instead. */
    const sharedCaption = (d: HeadToHeadData): string | null =>
      d.left.caption === d.right.caption ? d.left.caption : null;

    const el = (className: string, text: string): HTMLElement => {
      const node = document.createElement('div');
      node.className = className;
      node.textContent = text;
      return node;
    };

    const draw = (next: HeadToHeadData) => {
      setBackground(root, next.sport);
      current = next;
      drawSide('left', next.left);
      drawSide('right', next.right);
      const common = sharedCaption(next);
      // "Moore vs Hackman", with what the numbers are (or the sport) under it.
      titleEl.textContent = `${splitName(next.left.player.name).last} vs ${splitName(next.right.player.name).last}`;
      setOptionalText(subEl, common ?? next.sportLabel);
      for (const s of ['left', 'right'] as const) {
        // When the sides differ ("vs. Duke, W 78-71" and "vs. Ohio, L 60-70") each card says its own.
        const side = next[s];
        setOptionalText(
          sides[s].caption,
          common === null ? [side.caption, side.detail].filter(Boolean).join(' · ') : null,
        );
      }
      root.dataset['rows'] = String(next.rows.length);
      rowsEl.replaceChildren(
        ...next.rows.map((row) => {
          const node = document.createElement('div');
          node.className = 'h2h-row';
          const left = el('h2h-value', row.left);
          const right = el('h2h-value', row.right);
          if (row.better === 'left') left.dataset['better'] = '';
          if (row.better === 'right') right.dataset['better'] = '';
          // A tie, or a stat that cannot be compared, keeps both values bright.
          if (row.better === null) {
            left.dataset['tie'] = '';
            right.dataset['tie'] = '';
          }
          node.append(left, el('h2h-label', row.label), right);
          return node;
        }),
      );
    };
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(titleEl, [titleEl.textContent ?? ''], { maxPx: 100, minPx: 56 }, ctx.log, 'Title');
        if (!subEl.hidden)
          fitSlot(subEl, [subEl.textContent ?? ''], { maxPx: 36, minPx: 22 }, ctx.log, 'Subtitle');
        for (const s of ['left', 'right'] as const) {
          const { player } = current[s];
          const p = sides[s];
          // A long surname shrinks. The caption, when there is one, only shrinks.
          fitSlot(p.name, [splitName(player.name).last], { maxPx: 84, minPx: 44 }, ctx.log, 'Name');
          if (!p.caption.hidden) {
            fitSlot(
              p.caption,
              [p.caption.textContent ?? ''],
              { maxPx: 24, minPx: 16 },
              ctx.log,
              'Caption',
            );
          }
        }
        const valueMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--h2h-value-size')) || 78;
        rowsEl.querySelectorAll<HTMLElement>('.h2h-value').forEach((el) => {
          fitSlot(el, [el.textContent ?? ''], { maxPx: valueMax, minPx: 36 }, ctx.log, 'Value');
        });
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
