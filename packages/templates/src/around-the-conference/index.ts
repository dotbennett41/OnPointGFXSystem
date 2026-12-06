import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, slot } from '../dom.ts';
import { drawHeadline, drawPlate, drawTeamColor, fitHeadline } from '../shared/parts.ts';
import { AroundData, type AroundGame, type GameTeam } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { AroundData } from './data.ts';
export { aroundFromGames } from './from-schema.ts';

// Template 5: the conference's games as a scoreboard. One column up to 4 games, two above. The
// home team's game is picked out. A game not played shows its date and time in place of scores.

const ONE_COLUMN_GAMES = 4;

export const aroundTheConference: Template<AroundData> = {
  manifest: manifest as Template<AroundData>['manifest'],
  schema: AroundData as unknown as Template<AroundData>['schema'],

  mount(data, ctx): TemplateInstance<AroundData> {
    const root = fromHtml(html, 'xp-t-around');
    const titleEl = slot(root, 'title');
    const subtitleEl = slot(root, 'subtitle');
    const gamesEl = slot(root, 'games');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    function teamRow(side: GameTeam, played: boolean): HTMLElement {
      const row = el('div', 'ac-team');
      row.toggleAttribute('data-winner', side.winner);
      drawTeamColor(row, 'row', side.team, ctx);
      const plate = el('span', 'xp-plate');
      const logo = document.createElement('img');
      logo.alt = '';
      const mono = el('span', '');
      plate.append(logo, mono);
      drawPlate({ logo, mono }, side.team, ctx);
      row.append(
        plate,
        el('span', 'ac-name', side.team.name),
        el('span', 'ac-score', played && side.score !== null ? String(side.score) : ''),
      );
      return row;
    }

    function gameCard(game: AroundGame): HTMLElement {
      const card = el('div', 'ac-game');
      card.toggleAttribute('data-home', game.highlight);
      card.append(
        teamRow(game.away, game.played),
        teamRow(game.home, game.played),
        el('div', 'ac-status', game.status),
      );
      return card;
    }

    function draw(next: AroundData) {
      current = next;
      titleEl.textContent = next.title;
      subtitleEl.textContent = next.sportLabel ? `${next.sportLabel} scores` : 'Scores';
      const two = next.games.length > ONE_COLUMN_GAMES;
      root.toggleAttribute('data-two', two);
      const perColumn = two ? Math.ceil(next.games.length / 2) : next.games.length;
      const columns = two
        ? [next.games.slice(0, perColumn), next.games.slice(perColumn)]
        : [next.games];
      gamesEl.replaceChildren(
        ...columns.map((games) => {
          const column = el('div', 'ac-col');
          column.append(...games.map(gameCard));
          return column;
        }),
      );
      drawHeadline(root, headlineBand, headlineEl, next.headline);
    }
    draw(data);

    return {
      element: root,
      fit() {
        const max = parseFloat(getComputedStyle(root).getPropertyValue('--ac-name-size')) || 44;
        const rows = [...gamesEl.querySelectorAll<HTMLElement>('.ac-name')];
        // Name cells are in data order: for each game, away then home, column by column.
        const order = current.games.flatMap((g) => [g.away.team, g.home.team]);
        rows.forEach((nameEl, i) => {
          const team = order[i];
          if (!team) return;
          fitSlot(
            nameEl,
            [team.name, team.shortName ?? '', team.abbrev],
            { maxPx: max, minPx: 22 },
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
