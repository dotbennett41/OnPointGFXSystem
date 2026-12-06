import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawPlate, drawTeamColor } from '../shared/parts.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { PlayerCardData } from './data.ts';
import { PlayerCardData } from './data.ts';

// Template 9: a player's photo, name and key stats for the season or for one game.

export const playerCard: Template<PlayerCardData> = {
  manifest: manifest as Template<PlayerCardData>['manifest'],
  schema: PlayerCardData as unknown as Template<PlayerCardData>['schema'],

  mount(data, ctx): TemplateInstance<PlayerCardData> {
    const root = fromHtml(html, 'xp-t-player');
    const photo = slot(root, 'photo');
    const photoParts = {
      box: photo,
      img: slot<HTMLImageElement>(root, 'photo-img'),
      number: slot(root, 'photo-number'),
      logo: slot<HTMLImageElement>(root, 'photo-logo'),
      mono: slot(root, 'photo-mono'),
    };
    const teamPlate = {
      logo: slot<HTMLImageElement>(root, 'team-logo'),
      mono: slot(root, 'team-mono'),
    };
    const teamName = slot(root, 'team-name');
    const nameEl = slot(root, 'name');
    const metaEl = slot(root, 'meta');
    const captionEl = slot(root, 'caption');
    const detailEl = slot(root, 'detail');
    const statsEl = slot(root, 'stats');
    const noteEl = slot(root, 'note');
    let current = data;

    const draw = (next: PlayerCardData) => {
      current = next;
      const { player } = next;
      drawTeamColor(photo, 'photo', player.team, ctx);
      drawPhoto(photoParts, player, ctx);
      drawPlate(teamPlate, player.team, ctx);
      teamName.textContent = player.team.name;
      nameEl.textContent = player.name;
      setOptionalText(
        metaEl,
        [player.number ? `#${player.number}` : null, player.position, player.classYear]
          .filter(Boolean)
          .join(' · '),
      );
      captionEl.textContent = next.caption;
      setOptionalText(detailEl, next.detail);

      statsEl.replaceChildren(
        ...next.stats.map((s) => {
          const tile = document.createElement('div');
          tile.className = 'pc-stat';
          const value = document.createElement('div');
          value.className = 'pc-stat-value';
          value.textContent = s.value;
          const label = document.createElement('div');
          label.className = 'pc-stat-label';
          label.textContent = s.label;
          tile.append(value, label);
          return tile;
        }),
      );
      statsEl.hidden = next.stats.length === 0;
      setOptionalText(noteEl, next.stats.length === 0 ? next.note : null);
      root.dataset['stats'] = String(next.stats.length);
      root.dataset['scope'] = next.scope;
    };
    draw(data);

    return {
      element: root,
      fit() {
        // A long name shrinks, then becomes initial and surname. The caption only shrinks.
        fitSlot(
          nameEl,
          [current.player.name, ...(current.player.shortName ? [current.player.shortName] : [])],
          { maxPx: 132, minPx: 64 },
          ctx.log,
          'Name',
        );
        fitSlot(captionEl, [current.caption], { maxPx: 46, minPx: 28 }, ctx.log, 'Caption');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
