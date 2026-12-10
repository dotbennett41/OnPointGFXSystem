import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { drawPhoto, drawTeamColor, setBackground, splitName } from '../shared/parts.ts';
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
    const firstEl = slot(root, 'first');
    const nameEl = slot(root, 'name');
    const subEl = slot(root, 'sub');
    const metaEl = slot(root, 'meta');
    const statsEl = slot(root, 'stats');
    const noteEl = slot(root, 'note');
    let current = data;

    const draw = (next: PlayerCardData) => {
      setBackground(root, next.sport);
      current = next;
      const { player } = next;
      // The team color goes on the root, so the photo field and the stat bars share it.
      drawTeamColor(root, 'photo', player.team, ctx);
      drawPhoto(photoParts, player, ctx, { numberOverCutout: true });
      const { first, last } = splitName(player.name);
      setOptionalText(firstEl, first);
      nameEl.textContent = last;
      // Class and position on the tab. The number is drawn large on the photo.
      setOptionalText(metaEl, [player.classYear, player.position].filter(Boolean).join(' · '));
      subEl.textContent = [next.caption, next.detail].filter(Boolean).join(' · ');

      statsEl.replaceChildren(
        ...next.stats.map((s) => {
          const tile = document.createElement('div');
          tile.className = 'pc-stat';
          tile.dataset['p'] = 'row';
          const value = document.createElement('div');
          value.className = 'pc-stat-value';
          value.textContent = s.value;
          const label = document.createElement('div');
          label.className = 'pc-stat-label';
          label.textContent = s.label;
          tile.append(label, value);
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
        // A long surname shrinks. The first name and the caption only shrink.
        const lastMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--pc-last-size')) || 150;
        fitSlot(
          nameEl,
          [splitName(current.player.name).last],
          { maxPx: lastMax, minPx: 64 },
          ctx.log,
          'Name',
        );
        if (!firstEl.hidden) {
          fitSlot(
            firstEl,
            [firstEl.textContent ?? ''],
            { maxPx: 38, minPx: 24 },
            ctx.log,
            'First name',
          );
        }
        fitSlot(subEl, [subEl.textContent ?? ''], { maxPx: 36, minPx: 22 }, ctx.log, 'Caption');
        const valueMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--pc-stat-value-size')) || 84;
        statsEl.querySelectorAll<HTMLElement>('.pc-stat-value').forEach((el) => {
          fitSlot(el, [el.textContent ?? ''], { maxPx: valueMax, minPx: 40 }, ctx.log, 'Stat');
        });
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
