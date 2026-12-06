import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawHeadline, drawPhoto, drawPlate, drawTeamColor, fitHeadline } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { LeadersData } from './data.ts';
import { LeadersData, type LeaderRow } from './data.ts';

// Template 10: the top players in a stat category, with a headshot or the team's logo.

export const statLeaders: Template<LeadersData> = {
  manifest: manifest as Template<LeadersData>['manifest'],
  schema: LeadersData as unknown as Template<LeadersData>['schema'],

  mount(data, ctx: MountContext): TemplateInstance<LeadersData> {
    const root = fromHtml(html, 'xp-t-leaders');
    const titleEl = slot(root, 'title');
    const subtitleEl = slot(root, 'subtitle');
    const rowsEl = slot(root, 'rows');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const el = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      className: string,
      text?: string,
    ): HTMLElementTagNameMap[K] => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function face(row: LeaderRow): HTMLElement {
      const wrap = el('div', 'sl-face');
      const { player } = row;
      if (player.headshot) {
        const box = el('div', 'xp-photo');
        const parts = {
          box,
          img: el('img', 'xp-photo-cutout'),
          number: el('span', 'xp-photo-number'),
          logo: el('img', 'xp-photo-logo'),
          mono: el('span', 'xp-photo-mono'),
        };
        parts.img.alt = '';
        parts.logo.alt = '';
        box.append(parts.logo, parts.mono, parts.img, parts.number);
        drawTeamColor(box, 'photo', player.team, ctx);
        drawPhoto(parts, player, ctx);
        wrap.append(box);
      } else {
        const plate = el('span', 'xp-plate');
        const logo = el('img', '');
        logo.alt = '';
        const mono = el('span', '');
        plate.append(logo, mono);
        drawPlate({ logo, mono }, player.team, ctx);
        wrap.append(plate);
      }
      return wrap;
    }

    function rowEl(row: LeaderRow, index: number, showTeam: boolean): HTMLElement {
      const node = el('div', 'sl-row');
      node.toggleAttribute('data-first', index === 0);
      // The stripe takes the team's color through the same rule as everything else (--row-color).
      drawTeamColor(node, 'row', row.player.team, ctx);
      const who = el('div', 'sl-who');
      who.append(el('div', 'sl-name', row.player.name));
      if (showTeam) who.append(el('div', 'sl-team', row.player.team.name));
      node.append(el('div', 'sl-rank', row.rank), face(row), who, el('div', 'sl-value', row.value));
      return node;
    }

    function draw(next: LeadersData) {
      current = next;
      titleEl.textContent = next.title;
      setOptionalText(subtitleEl, next.subtitle);
      rowsEl.replaceChildren(...next.rows.map((r, i) => rowEl(r, i, next.showTeam)));
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitHeadline(headlineEl, current.headline, ctx);
        fitSlot(titleEl, [current.title], { maxPx: 96, minPx: 56 }, ctx.log, 'Title');
        rowsEl.querySelectorAll<HTMLElement>('.sl-name').forEach((nameEl, i) => {
          const player = current.rows[i]!.player;
          fitSlot(
            nameEl,
            [player.name, ...(player.shortName ? [player.shortName] : [])],
            { maxPx: parseFloat(getComputedStyle(nameEl).fontSize) || 64, minPx: 36 },
            ctx.log,
            'Name',
          );
        });
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
