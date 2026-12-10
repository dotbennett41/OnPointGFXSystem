import type { MountContext, Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawTeamColor, setBackground, splitName } from '../shared/parts.ts';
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
    const cardsEl = slot(root, 'rows');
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

    /** One leader: a tall card with the player on the team's color, the rank and value on it. */
    function card(row: LeaderRow, showTeam: boolean): HTMLElement {
      const { player } = row;
      const node = el('section', 'sl-card');
      node.dataset['p'] = 'pane';
      const field = el('div', 'xp-photo xp-photo-wm sl-field');
      const parts = {
        box: field,
        img: el('img', 'xp-photo-cutout xp-photo-fill'),
        number: el('span', 'xp-photo-number'),
        logo: el('img', 'xp-photo-logo'),
        mono: el('span', 'xp-photo-mono'),
      };
      parts.img.alt = '';
      parts.logo.alt = '';
      parts.logo.dataset['p'] = 'wm';
      parts.mono.dataset['p'] = 'wm';
      const tab = el('span', 'sl-tab', row.rank);
      tab.dataset['p'] = 'tab';
      const pill = el('span', 'sl-pill', row.value);
      pill.dataset['p'] = 'pill';
      field.append(parts.logo, parts.mono, parts.img, parts.number, tab);
      drawTeamColor(field, 'photo', player.team, ctx);
      drawPhoto(parts, player, ctx);

      const { first, last } = splitName(player.name);
      const nm = el('div', 'sl-nm');
      const firstEl = el(
        'div',
        'sl-first',
        [first, player.position].filter(Boolean).join(' \u00b7 '),
      );
      firstEl.hidden = firstEl.textContent === '';
      const nameEl = el('div', 'sl-name', last);
      const teamEl = el('div', 'sl-team', player.team.name);
      teamEl.hidden = !showTeam;
      nm.append(firstEl, nameEl, teamEl);
      // The value sits in a strip under the photo, never over it, so it cannot cover a face.
      node.append(field, pill, nm);
      return node;
    }

    function draw(next: LeadersData) {
      setBackground(root, next.sport);
      current = next;
      // A producer's headline takes the big title; the category moves into the line under it.
      const headline = next.headline;
      root.toggleAttribute('data-headline', headline !== null);
      titleEl.textContent = headline ?? next.title;
      setOptionalText(
        subtitleEl,
        headline === null
          ? next.subtitle
          : [next.title, next.subtitle].filter(Boolean).join(' \u00b7 '),
      );
      root.style.setProperty('--n', String(next.rows.length));
      cardsEl.replaceChildren(...next.rows.map((r) => card(r, next.showTeam)));
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(
          titleEl,
          [titleEl.textContent ?? ''],
          { maxPx: 100, minPx: 56, maxLines: current.headline ? 2 : 1 },
          ctx.log,
          current.headline ? 'Headline' : 'Title',
        );
        if (!subtitleEl.hidden)
          fitSlot(
            subtitleEl,
            [subtitleEl.textContent ?? ''],
            { maxPx: 36, minPx: 22 },
            ctx.log,
            'Subtitle',
          );
        cardsEl.querySelectorAll<HTMLElement>('.sl-card').forEach((card, i) => {
          const player = current.rows[i]!.player;
          const nameMax =
            parseFloat(getComputedStyle(root).getPropertyValue('--sl-last-size')) || 62;
          // Each line of the name block shrinks to the card's width; none wraps.
          const lines: [string, string, number, number, string][] = [
            ['.sl-first', card.querySelector('.sl-first')?.textContent ?? '', 30, 18, 'First name'],
            ['.sl-name', splitName(player.name).last, nameMax, 26, 'Name'],
            ['.sl-team', player.team.name, 24, 15, 'School'],
          ];
          for (const [selector, text, maxPx, minPx, label] of lines) {
            const lineEl = card.querySelector<HTMLElement>(selector)!;
            if (!lineEl.hidden) fitSlot(lineEl, [text], { maxPx, minPx }, ctx.log, label);
          }
        });
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
