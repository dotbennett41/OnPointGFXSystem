import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPlate, drawTeamColor, setBackground } from '../shared/parts.ts';
import { StandingsData, type StandingsRow } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { StandingsData } from './data.ts';
export { standingsFromTable } from './from-schema.ts';

// Template 7: a conference table. Up to 6 rows in one pane, more in two. The home team's row is
// picked out. Games back or points show when the sport has them.

const ONE_PANE_ROWS = 6;
const DENSE_FROM = 7;

export const standings: Template<StandingsData> = {
  manifest: manifest as Template<StandingsData>['manifest'],
  schema: StandingsData as unknown as Template<StandingsData>['schema'],

  mount(data, ctx): TemplateInstance<StandingsData> {
    const root = fromHtml(html, 'xp-t-standings');
    const titleEl = slot(root, 'title');
    const subtitleEl = slot(root, 'subtitle');
    const tablesEl = slot(root, 'tables');
    const noteEl = slot(root, 'note');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function header(next: StandingsData, showConference: boolean): HTMLElement {
      const head = el('div', 'st-hdr');
      head.append(el('span', ''), el('span', ''), el('span', ''));
      if (showConference) head.append(el('span', 'st-num', 'CONF'));
      head.append(el('span', 'st-num', 'ALL'));
      if (next.extraLabel) head.append(el('span', 'st-num', next.extraLabel));
      return head;
    }

    function rowElement(
      row: StandingsRow,
      index: number,
      showConference: boolean,
      showExtra: boolean,
    ) {
      const node = el('div', 'st-row');
      node.dataset['p'] = 'row';
      // Rows of every pane start together, so each one waits its turn within its own pane.
      node.style.setProperty('--i', String(index));
      node.toggleAttribute('data-home', row.highlight);
      drawTeamColor(node, 'row', row.team, ctx);

      const logoBox = el('span', 'st-logo');
      const logo = document.createElement('img');
      logo.alt = '';
      const mono = el('span', '');
      logoBox.append(logo, mono);
      drawPlate({ logo, mono }, row.team, ctx, row.highlight ? 'team-color' : 'panel');

      node.append(el('span', 'st-rank', row.rank), logoBox, el('span', 'st-name', row.team.name));
      if (showConference) node.append(el('span', 'st-num', row.conference ?? ''));
      node.append(el('span', 'st-num', row.overall ?? ''));
      if (showExtra) node.append(el('span', 'st-num', row.extra ?? ''));
      return node;
    }

    function draw(next: StandingsData) {
      setBackground(root, next.sport);
      current = next;
      const headline = next.headline;
      root.toggleAttribute('data-headline', headline !== null);
      const standingsLabel = next.sportLabel ? `${next.sportLabel} standings` : 'Standings';
      // A producer's headline takes the big title; the conference moves into the line under it.
      titleEl.textContent = headline ?? `${next.title} standings`;
      setOptionalText(
        subtitleEl,
        headline === null ? next.sportLabel : `${next.title} \u00b7 ${standingsLabel}`,
      );
      setOptionalText(noteEl, next.note);

      const showConference = next.rows.some((r) => r.conference !== null);
      const showExtra = next.extraLabel !== null;
      const two = next.rows.length > ONE_PANE_ROWS;
      const perPane = two ? Math.ceil(next.rows.length / 2) : next.rows.length;
      root.toggleAttribute('data-two', two);
      root.toggleAttribute('data-noconf', !showConference);
      root.toggleAttribute('data-extra', showExtra);
      root.toggleAttribute('data-dense', perPane >= DENSE_FROM);
      // The header and every row share one grid: the rank, the logo, the name and a number column each.
      root.style.setProperty(
        '--st-cols',
        String(1 + (showConference ? 1 : 0) + (showExtra ? 1 : 0)),
      );
      tablesEl.style.setProperty('--panes', String(two ? 2 : 1));

      const columns = two ? [next.rows.slice(0, perPane), next.rows.slice(perPane)] : [next.rows];
      tablesEl.replaceChildren(
        ...columns.map((rows) => {
          const pane = el('section', 'st-pane');
          pane.dataset['p'] = 'pane';
          pane.append(
            header(next, showConference),
            ...rows.map((r, i) => rowElement(r, i, showConference, showExtra)),
          );
          return pane;
        }),
      );
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(
          titleEl,
          [titleEl.textContent ?? ''],
          { maxPx: 84, minPx: 48, maxLines: current.headline ? 2 : 1 },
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
        const nameMax = parseFloat(getComputedStyle(root).getPropertyValue('--st-name-size')) || 50;
        const names = [...tablesEl.querySelectorAll<HTMLElement>('.st-name')];
        const order = current.rows;
        names.forEach((nameEl, i) => {
          const team = order[i]?.team;
          if (!team) return;
          fitSlot(
            nameEl,
            [team.name, team.shortName ?? '', team.abbrev].filter(Boolean),
            { maxPx: nameMax, minPx: 22 },
            ctx.log,
            `${team.name} name`,
          );
        });
        if (current.note)
          fitSlot(noteEl, [current.note], { maxPx: 28, minPx: 20 }, ctx.log, 'Note');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
