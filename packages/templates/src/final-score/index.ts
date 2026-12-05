import { applyVars, matchupVars } from '@extra-point/stage';
import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import { FinalScoreData, type Side } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { FinalScoreData } from './data.ts';
export { finalScoreFromGame } from './from-schema.ts';

// Template 4: both teams, the score, the record, the final status and an optional line score.

const MAX_PERIOD_COLUMNS = 14;
// A team block has a border and sits on the backdrop, so a dark team color is fine there. Only a
// color nearly the same as the backdrop is swapped for the secondary.
const BLOCK_MIN_RATIO = 1.2;

export const finalScore: Template<FinalScoreData> = {
  manifest: manifest as Template<FinalScoreData>['manifest'],
  schema: FinalScoreData as unknown as Template<FinalScoreData>['schema'],

  mount(data, ctx): TemplateInstance<FinalScoreData> {
    const root = fromHtml(html, 'xp-t-final-score');
    let current = data;

    const parts = (side: 'away' | 'home') => ({
      card: slot(root, side),
      logo: slot<HTMLImageElement>(root, `${side}-logo`),
      mono: slot(root, `${side}-mono`),
      name: slot(root, `${side}-name`),
      record: slot(root, `${side}-record`),
      score: slot(root, `${side}-score`),
    });
    const ui = { away: parts('away'), home: parts('home') };
    const statusEl = slot(root, 'status');
    const headlineBand = slot(root, 'headline-band');
    const headlineEl = slot(root, 'headline');
    const lineEl = slot<HTMLTableElement>(root, 'line');
    const detailEl = slot(root, 'detail');

    function drawSide(side: 'away' | 'home', team: Side, showScore: boolean, winner: boolean) {
      const p = ui[side];
      p.name.textContent = team.name;
      setOptionalText(p.record, team.record);
      p.score.textContent = showScore && team.score !== null ? String(team.score) : '';
      p.score.hidden = !showScore;
      p.card.toggleAttribute('data-winner', winner);

      // A logo that is missing, or fails to load, becomes the abbreviation in the plate.
      p.mono.textContent = team.abbrev;
      const showMono = () => {
        p.logo.hidden = true;
        p.mono.hidden = false;
      };
      if (team.logo) {
        p.logo.hidden = false;
        p.mono.hidden = true;
        p.logo.onerror = () => {
          ctx.log('warn', `Logo for ${team.name} did not load: ${team.logo}`);
          showMono();
        };
        if (p.logo.getAttribute('src') !== team.logo) p.logo.src = team.logo;
      } else {
        p.logo.removeAttribute('src');
        showMono();
      }
    }

    // Colors are picked for both teams together, so two similar colors are told apart.
    function drawColors(next: FinalScoreData) {
      const { vars, warnings } = matchupVars(
        { away: next.away.colors, home: next.home.colors },
        ctx.backdrop,
        next.featured ?? 'home',
        BLOCK_MIN_RATIO,
      );
      applyVars(root, vars);
      for (const warning of warnings) {
        const side = warning.slice(0, warning.indexOf(':')) as 'away' | 'home';
        ctx.log('warn', `${next[side].name}: ${warning}`);
      }
    }

    function drawLine(next: FinalScoreData, showScore: boolean) {
      const line = next.lineScore;
      const usable =
        showScore &&
        line !== null &&
        line.labels.length > 0 &&
        line.away.length === line.labels.length &&
        line.home.length === line.labels.length;
      if (line && showScore && !usable)
        ctx.log('warn', 'Line score columns do not match, so it was not drawn');
      lineEl.hidden = !usable;
      root.toggleAttribute('data-line', usable);
      lineEl.replaceChildren();
      if (!usable || !line) return;

      const from = Math.max(0, line.labels.length - MAX_PERIOD_COLUMNS);
      if (from > 0) ctx.log('info', `Line score shows the last ${MAX_PERIOD_COLUMNS} periods`);
      const cell = (tag: 'th' | 'td', text: string, className?: string) => {
        const el = document.createElement(tag);
        el.textContent = text;
        if (className) el.className = className;
        return el;
      };
      const head = lineEl.createTHead().insertRow();
      head.append(cell('th', '', 'fs-line-team'));
      for (const label of line.labels.slice(from)) head.append(cell('th', label));
      head.append(cell('th', 'T', 'fs-line-total'));
      const body = lineEl.createTBody();
      for (const side of ['away', 'home'] as const) {
        const row = body.insertRow();
        row.append(cell('td', next[side].abbrev, 'fs-line-team'));
        for (const n of line[side].slice(from)) row.append(cell('td', String(n)));
        row.append(cell('td', String(next[side].score ?? ''), 'fs-line-total'));
      }
    }

    function draw(next: FinalScoreData) {
      current = next;
      const played = next.status === 'final' || next.status === 'in_progress';
      const showScore = played && next.away.score !== null && next.home.score !== null;
      const decided = next.status === 'final' && showScore && next.away.score !== next.home.score;
      const awayWins = decided && (next.away.score ?? 0) > (next.home.score ?? 0);

      root.toggleAttribute('data-noscore', !showScore);
      drawSide('away', next.away, showScore, awayWins);
      drawSide('home', next.home, showScore, decided && !awayWins);
      drawColors(next);
      statusEl.textContent = next.statusLabel;
      drawLine(next, showScore);
      const headline = setOptionalText(headlineEl, next.headline, headlineBand);
      root.toggleAttribute('data-headline', headline !== null);
      setOptionalText(detailEl, next.detail);
    }
    draw(data);

    return {
      element: root,
      fit() {
        const nameMax = parseFloat(getComputedStyle(root).getPropertyValue('--fs-name-size')) || 76;
        for (const side of ['away', 'home'] as const) {
          const team = current[side];
          const forms = [team.name, team.shortName ?? '', team.abbrev];
          fitSlot(
            ui[side].name,
            forms,
            { maxPx: nameMax, minPx: 34 },
            ctx.log,
            `${team.name} name`,
          );
        }
        // One word stays on one line and shrinks; a phrase may take two lines.
        statusEl.style.whiteSpace = /\s/.test(current.statusLabel) ? 'normal' : 'nowrap';
        fitSlot(
          statusEl,
          [current.statusLabel],
          { maxPx: 58, minPx: 28, maxLines: 2 },
          ctx.log,
          'Status',
        );
        if (current.headline) {
          fitSlot(
            headlineEl,
            [current.headline],
            { maxPx: 84, minPx: 44, maxLines: 2 },
            ctx.log,
            'Headline',
          );
        }
        if (current.detail)
          fitSlot(detailEl, [current.detail], { maxPx: 30, minPx: 20 }, ctx.log, 'Detail');
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
