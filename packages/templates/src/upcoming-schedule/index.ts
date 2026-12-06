import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawHeadline, drawPlate, drawTeamColor, fitHeadline } from '../shared/parts.ts';
import { ScheduleData, type ScheduleGame } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { ScheduleData } from './data.ts';
export { scheduleFromGames } from './from-schema.ts';

// Template 6: a team's next games, with date, vs or at, opponent, time and TV.

const MANY_ROWS = 5;

export const upcomingSchedule: Template<ScheduleData> = {
  manifest: manifest as Template<ScheduleData>['manifest'],
  schema: ScheduleData as unknown as Template<ScheduleData>['schema'],

  mount(data, ctx): TemplateInstance<ScheduleData> {
    const root = fromHtml(html, 'xp-t-schedule');
    const teamBlock = slot(root, 'team-block');
    const teamName = slot(root, 'team-name');
    const subtitle = slot(root, 'subtitle');
    const rowsEl = slot(root, 'rows');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function row(game: ScheduleGame): HTMLElement {
      const node = el('div', 'us-row');
      drawTeamColor(node, 'row', game.opponent, ctx);
      const plate = el('span', 'xp-plate');
      const logo = document.createElement('img');
      logo.alt = '';
      const mono = el('span', '');
      plate.append(logo, mono);
      drawPlate({ logo, mono }, game.opponent, ctx);
      const text = el('div', 'us-opp-text');
      const record = el('div', 'us-opp-record');
      setOptionalText(record, game.record);
      text.append(el('div', 'us-opp-name', game.opponent.name), record);
      const time = el('span', 'us-time', game.time);
      time.toggleAttribute('data-tba', game.time === 'TBA');
      node.append(
        el('span', 'us-date', game.date),
        el('span', 'us-site', game.site === 'home' ? 'vs' : 'at'),
        opponentCell(plate, text),
        time,
      );
      if (game.tv) node.append(el('span', 'us-tv', game.tv));
      return node;
    }
    // The opponent cell: plate and text side by side.
    function opponentCell(plate: HTMLElement, text: HTMLElement): HTMLElement {
      const cell = el('div', 'us-opp');
      cell.append(plate, text);
      return cell;
    }

    function draw(next: ScheduleData) {
      current = next;
      teamName.textContent = next.team.name;
      subtitle.textContent = next.sportLabel
        ? `${next.sportLabel} · upcoming schedule`
        : 'Upcoming schedule';
      drawTeamColor(teamBlock, 'team', next.team, ctx);
      const teamPlate = {
        logo: slot<HTMLImageElement>(root, 'team-logo'),
        mono: slot(root, 'team-mono'),
      };
      drawPlate(teamPlate, next.team, ctx);
      root.toggleAttribute('data-many', next.games.length >= MANY_ROWS);
      // The TV column is dropped for everybody when no game has one.
      root.toggleAttribute(
        'data-notv',
        next.games.every((g) => !g.tv),
      );
      rowsEl.replaceChildren(...next.games.map(row));
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        fitSlot(
          teamName,
          [current.team.name, current.team.shortName ?? '', current.team.abbrev],
          { maxPx: 84, minPx: 44 },
          ctx.log,
          `${current.team.name} name`,
        );
        const max = parseFloat(getComputedStyle(root).getPropertyValue('--us-name-size')) || 52;
        [...rowsEl.querySelectorAll<HTMLElement>('.us-opp-name')].forEach((nameEl, i) => {
          const team = current.games[i]?.opponent;
          if (!team) return;
          fitSlot(
            nameEl,
            [team.name, team.shortName ?? '', team.abbrev],
            { maxPx: max, minPx: 24 },
            ctx.log,
            `${team.name} name`,
          );
        });
        fitHeadline(headlineEl, current.headline, ctx);
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
