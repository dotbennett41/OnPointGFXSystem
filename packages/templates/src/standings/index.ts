import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawHeadline, drawPlate, drawTeamColor, fitHeadline } from '../shared/parts.ts';
import { StandingsData, type StandingsRow } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { StandingsData } from './data.ts';
export { standingsFromTable } from './from-schema.ts';

// Template 7: a conference table. Up to 8 rows in one column, more in two. The home team's row is
// picked out. Games back or points show when the sport has them.

const ONE_COLUMN_ROWS = 8;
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
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function header(next: StandingsData, showConference: boolean): HTMLElement {
      const head = el('div', 'st-head');
      head.append(el('span', 'st-rank', '#'), el('span', 'st-team', 'TEAM'));
      if (showConference) head.append(el('span', 'st-num', 'CONF'));
      head.append(el('span', 'st-num', 'OVR'));
      if (next.extraLabel) head.append(el('span', 'st-num', next.extraLabel));
      return head;
    }

    function rowElement(row: StandingsRow, showConference: boolean, showExtra: boolean) {
      const node = el('div', 'st-row');
      node.toggleAttribute('data-home', row.highlight);
      drawTeamColor(node, 'row', row.team, ctx);

      const team = el('span', 'st-team');
      const plate = el('span', 'xp-plate');
      const logo = document.createElement('img');
      logo.alt = '';
      const mono = el('span', '');
      plate.append(logo, mono);
      drawPlate({ logo, mono }, row.team, ctx);
      const name = el('span', 'st-name', row.team.name);
      team.append(plate, name);

      node.append(el('span', 'st-rank', row.rank), team);
      if (showConference) node.append(el('span', 'st-num', row.conference ?? ''));
      node.append(el('span', 'st-num', row.overall ?? ''));
      if (showExtra) node.append(el('span', 'st-num', row.extra ?? ''));
      return node;
    }

    function draw(next: StandingsData) {
      current = next;
      titleEl.textContent = next.title;
      subtitleEl.textContent = next.sportLabel ? `${next.sportLabel} standings` : 'Standings';
      setOptionalText(noteEl, next.note);

      const showConference = next.rows.some((r) => r.conference !== null);
      const showExtra = next.extraLabel !== null;
      const two = next.rows.length > ONE_COLUMN_ROWS;
      const perColumn = two ? Math.ceil(next.rows.length / 2) : next.rows.length;
      root.toggleAttribute('data-two', two);
      root.toggleAttribute('data-noconf', !showConference);
      root.toggleAttribute('data-extra', showExtra);
      root.toggleAttribute('data-dense', perColumn >= DENSE_FROM);

      const columns = two
        ? [next.rows.slice(0, perColumn), next.rows.slice(perColumn)]
        : [next.rows];
      tablesEl.replaceChildren(
        ...columns.map((rows) => {
          const column = el('div', 'st-col');
          column.append(
            header(next, showConference),
            ...rows.map((r) => rowElement(r, showConference, showExtra)),
          );
          return column;
        }),
      );
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        const nameMax = parseFloat(getComputedStyle(root).getPropertyValue('--st-name-size')) || 46;
        const names = [...tablesEl.querySelectorAll<HTMLElement>('.st-name')];
        names.forEach((nameEl, i) => {
          const team = current.rows[i]?.team;
          if (!team) return;
          fitSlot(
            nameEl,
            [team.name, team.shortName ?? '', team.abbrev],
            { maxPx: nameMax, minPx: 22 },
            ctx.log,
            `${team.name} name`,
          );
        });
        fitHeadline(headlineEl, current.headline, ctx);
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
