import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, slot } from '../dom.ts';
import { drawPlate, drawTeamColor, setBackground } from '../shared/parts.ts';
import { ScheduleData, type ScheduleGame } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { ScheduleData } from './data.ts';
export { scheduleFromGames } from './from-schema.ts';

// Template 6: a team's next games, with date, vs or at, opponent, time and TV.

export const upcomingSchedule: Template<ScheduleData> = {
  manifest: manifest as Template<ScheduleData>['manifest'],
  schema: ScheduleData as unknown as Template<ScheduleData>['schema'],

  mount(data, ctx): TemplateInstance<ScheduleData> {
    const root = fromHtml(html, 'xp-t-schedule');
    const titleEl = slot(root, 'title');
    const subtitleEl = slot(root, 'subtitle');
    const cardsEl = slot(root, 'rows');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    /** "Sat, Dec 5" into the weekday and the month and day. A date with no comma is all month and day. */
    function splitDate(date: string): { dow: string; md: string } {
      const [dow, ...rest] = date.split(',');
      return rest.length > 0
        ? { dow: (dow ?? '').trim(), md: rest.join(',').trim() }
        : { dow: '', md: date.trim() };
    }

    /** One game: the date tab, the opponent's color field, and the name and channel under it. */
    function card(game: ScheduleGame): HTMLElement {
      const node = el('section', 'us-card');
      node.dataset['p'] = 'pane';

      const { dow, md } = splitDate(game.date);
      const dtab = el('div', 'us-dtab');
      dtab.dataset['p'] = 'tab';
      const dowEl = el('span', 'us-dow', dow);
      dowEl.hidden = dow === '';
      dtab.append(dowEl, el('b', 'us-md', md));

      const field = el('div', 'us-field xp-pane');
      const logo = el('img', 'xp-wm') as HTMLImageElement;
      logo.alt = '';
      logo.dataset['p'] = 'wm';
      const mono = el('span', 'xp-wm xp-wm-mono');
      mono.dataset['p'] = 'wm';
      drawPlate({ logo, mono }, game.opponent, ctx);
      drawTeamColor(field, 'pane', game.opponent, ctx);
      const record = el('div', 'us-record', game.record ?? '');
      record.hidden = game.record === null;
      const center = el('div', 'us-center');
      center.append(el('div', 'us-abbr', game.opponent.abbrev), record);
      const time = el('div', 'us-time', game.time);
      time.toggleAttribute('data-tba', game.time === 'TBA');
      field.append(
        logo,
        mono,
        el('div', 'us-site', game.site === 'home' ? 'vs' : 'at'),
        center,
        time,
      );

      const foot = el('div', 'us-foot');
      foot.append(el('div', 'us-name', game.opponent.name));
      if (game.tv) foot.append(el('div', 'us-tv', game.tv));
      node.append(dtab, field, foot);
      return node;
    }

    /** Who owns the "team" click target: the big title, or the line under a headline. */
    function placeTeamSlot(headline: boolean) {
      const [from, to] = headline ? [titleEl, subtitleEl] : [subtitleEl, titleEl];
      from.removeAttribute('data-xp-slot');
      to.setAttribute('data-xp-slot', 'team');
    }

    function draw(next: ScheduleData) {
      setBackground(root, next.sport);
      current = next;
      const headline = next.headline;
      root.toggleAttribute('data-headline', headline !== null);
      const teamLine = [next.team.name, next.sportLabel].filter(Boolean).join(' ');
      const count = next.games.length === 1 ? 'Next game' : `Next ${next.games.length} games`;
      // A producer's headline takes the big title; the team moves into the line under it.
      titleEl.textContent = headline ?? teamLine;
      subtitleEl.textContent = headline === null ? count : `${teamLine} \u00b7 ${count}`;
      placeTeamSlot(headline !== null);
      root.style.setProperty('--n', String(next.games.length));
      root.dataset['n'] = String(next.games.length);
      cardsEl.replaceChildren(...next.games.map(card));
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
          current.headline ? 'Headline' : 'Team name',
        );
        fitSlot(
          subtitleEl,
          [subtitleEl.textContent ?? ''],
          { maxPx: 36, minPx: 22 },
          ctx.log,
          'Subtitle',
        );
        const abbrMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--us-abbr-size')) || 104;
        cardsEl.querySelectorAll<HTMLElement>('.us-card').forEach((cardEl, i) => {
          const team = current.games[i]!.opponent;
          // The big abbreviation and the school's name each shrink to the card; neither wraps.
          const lines: [string, string, number, number, string][] = [
            ['.us-abbr', team.abbrev, abbrMax, 44, 'Abbreviation'],
            ['.us-name', team.name, 34, 18, 'School'],
            ['.us-md', cardEl.querySelector('.us-md')?.textContent ?? '', 56, 30, 'Date'],
          ];
          for (const [selector, text, maxPx, minPx, label] of lines) {
            const lineEl = cardEl.querySelector<HTMLElement>(selector)!;
            fitSlot(lineEl, [text], { maxPx, minPx }, ctx.log, label);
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
