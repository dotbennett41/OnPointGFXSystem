import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, slot } from '../dom.ts';
import { drawPlate, drawTeamColor, setBackground } from '../shared/parts.ts';
import { AroundData, type AroundGame, type GameTeam } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import '../shared/shared.css';
import './template.css';

export { AroundData } from './data.ts';
export { aroundFromGames } from './from-schema.ts';

// Template 5: the conference's games as a scoreboard. One row of cards up to 4 games, two rows
// above. The home team's game is picked out. A game not played shows its date and time in place of scores.

const ONE_ROW_GAMES = 4;

export const aroundTheConference: Template<AroundData> = {
  manifest: manifest as Template<AroundData>['manifest'],
  schema: AroundData as unknown as Template<AroundData>['schema'],

  mount(data, ctx): TemplateInstance<AroundData> {
    const root = fromHtml(html, 'xp-t-around');
    const titleEl = slot(root, 'title');
    const subtitleEl = slot(root, 'subtitle');
    const gamesEl = slot(root, 'games');
    let current = data;

    const el = (tag: string, className: string, text?: string): HTMLElement => {
      const node = document.createElement(tag);
      node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    /** One team's half of a card: its color, the logo faint behind, the name and the score. */
    function half(side: GameTeam, other: GameTeam, played: boolean): HTMLElement {
      const node = el('div', 'ac-half xp-pane');
      node.toggleAttribute('data-winner', side.winner);
      // The side that lost is the one the other side beat; a tie dims neither.
      node.toggleAttribute('data-loser', !side.winner && other.winner);
      drawTeamColor(node, 'pane', side.team, ctx);
      const logo = el('img', 'xp-wm') as HTMLImageElement;
      logo.alt = '';
      logo.dataset['p'] = 'wm';
      const mono = el('span', 'xp-wm xp-wm-mono');
      mono.dataset['p'] = 'wm';
      drawPlate({ logo, mono }, side.team, ctx);
      const win = el('span', 'xp-pane-win');
      win.dataset['p'] = 'win';
      const score = el('div', 'ac-score', played && side.score !== null ? String(side.score) : '');
      score.dataset['p'] = 'score';
      node.append(logo, mono, win, el('div', 'ac-name', side.team.name), score);
      return node;
    }

    function gameCard(game: AroundGame): HTMLElement {
      const card = el('section', 'ac-card');
      card.dataset['p'] = 'pane';
      card.toggleAttribute('data-home', game.highlight);
      const status = el('div', 'ac-status');
      status.dataset['p'] = 'tab';
      status.append(el('div', 'ac-status-text', game.status));
      card.append(
        status,
        half(game.away, game.home, game.played),
        half(game.home, game.away, game.played),
      );
      return card;
    }

    function draw(next: AroundData) {
      setBackground(root, next.sport);
      current = next;
      const headline = next.headline;
      root.toggleAttribute('data-headline', headline !== null);
      const scores = next.sportLabel ? `${next.sportLabel} scores` : 'Scores';
      // A producer's headline takes the big title; the conference moves into the line under it.
      titleEl.textContent = headline ?? next.title;
      subtitleEl.textContent = headline === null ? scores : `${next.title} \u00b7 ${scores}`;
      root.toggleAttribute('data-two', next.games.length > ONE_ROW_GAMES);
      root.style.setProperty('--n', String(next.games.length));
      gamesEl.replaceChildren(...next.games.map(gameCard));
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
        fitSlot(
          subtitleEl,
          [subtitleEl.textContent ?? ''],
          { maxPx: 36, minPx: 22 },
          ctx.log,
          'Subtitle',
        );
        const size = (name: string, fallback: number) =>
          parseFloat(getComputedStyle(root).getPropertyValue(name)) || fallback;
        const nameMax = size('--ac-name-size', 56);
        const scoreMax = size('--ac-score-size', 170);
        const statusMax = size('--ac-status-size', 36);
        const sides = current.games.flatMap((g) => [g.away, g.home]);
        const names = [...gamesEl.querySelectorAll<HTMLElement>('.ac-name')];
        const scores = [...gamesEl.querySelectorAll<HTMLElement>('.ac-score')];
        // Names and scores are in data order: for each game, away then home.
        names.forEach((nameEl, i) => {
          const team = sides[i]?.team;
          if (!team) return;
          fitSlot(
            nameEl,
            [team.name, team.shortName ?? '', team.abbrev].filter(Boolean),
            { maxPx: nameMax, minPx: 24 },
            ctx.log,
            `${team.name} name`,
          );
        });
        scores.forEach((scoreEl) => {
          if (scoreEl.textContent)
            fitSlot(
              scoreEl,
              [scoreEl.textContent],
              { maxPx: scoreMax, minPx: 48 },
              ctx.log,
              'Score',
            );
        });
        gamesEl.querySelectorAll<HTMLElement>('.ac-status-text').forEach((statusEl, i) => {
          fitSlot(
            statusEl,
            [current.games[i]?.status ?? ''],
            { maxPx: statusMax, minPx: 16 },
            ctx.log,
            'Status',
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
