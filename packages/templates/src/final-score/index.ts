import type { Template, TemplateInstance } from '../contract.ts';
import { fitSlot, fromHtml, setOptionalText, slot } from '../dom.ts';
import {
  drawHeadline,
  drawPlate,
  drawTeamColor,
  fitHeadline,
  setBackground,
} from '../shared/parts.ts';
import { FinalScoreData, type Side } from './data.ts';
import manifest from './manifest.json' with { type: 'json' };
import html from './template.html?raw';
import './template.css';

export { FinalScoreData } from './data.ts';
export { finalScoreFromGame } from './from-schema.ts';

// Template 4: both teams, the score, the record, the final status and an optional line score.

const MAX_PERIOD_COLUMNS = 14;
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
    const dayEl = slot(root, 'detail-day');
    const venueEl = slot(root, 'detail-venue');

    function drawSide(side: 'away' | 'home', team: Side, showScore: boolean, winner: boolean) {
      const p = ui[side];
      p.name.textContent = team.name;
      setOptionalText(p.record, team.record);
      p.score.textContent = showScore && team.score !== null ? String(team.score) : '';
      p.score.hidden = !showScore;
      p.card.toggleAttribute('data-winner', winner);

      // A logo that is missing, or fails to load, becomes the abbreviation behind the text.
      drawPlate({ logo: p.logo, mono: p.mono }, team, ctx);
      drawTeamColor(root, side, team, ctx);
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
      // One row per period and a column for each team, so it fits the narrow middle pane.
      const head = lineEl.createTHead().insertRow();
      head.append(cell('th', ''), cell('th', next.away.abbrev), cell('th', next.home.abbrev));
      const body = lineEl.createTBody();
      line.labels.slice(from).forEach((label, k) => {
        const row = body.insertRow();
        row.append(
          cell('td', label, 'fs-line-period'),
          cell('td', String(line.away[from + k])),
          cell('td', String(line.home[from + k])),
        );
      });
      const total = body.insertRow();
      total.className = 'fs-line-total';
      total.append(
        cell('td', 'T', 'fs-line-period'),
        cell('td', String(next.away.score ?? '')),
        cell('td', String(next.home.score ?? '')),
      );
      root.style.setProperty('--fs-rows', String(line.labels.length - from + 2));
    }

    // The date on one line, the venue on a line below it.
    function drawDetail(text: string | null) {
      const [day, ...rest] = (text ?? '').split('\n');
      const shownDay = setOptionalText(dayEl, day ?? null);
      const shownVenue = setOptionalText(venueEl, rest.join(' '));
      detailEl.hidden = shownDay === null && shownVenue === null;
    }

    function draw(next: FinalScoreData) {
      setBackground(root, next.sport);
      current = next;
      const played = next.status === 'final' || next.status === 'in_progress';
      const showScore = played && next.away.score !== null && next.home.score !== null;
      const decided = next.status === 'final' && showScore && next.away.score !== next.home.score;
      const awayWins = decided && (next.away.score ?? 0) > (next.home.score ?? 0);

      root.toggleAttribute('data-noscore', !showScore);
      drawSide('away', next.away, showScore, awayWins);
      drawSide('home', next.home, showScore, decided && !awayWins);
      statusEl.textContent = next.statusLabel;
      drawLine(next, showScore);
      drawHeadline(root, headlineBand, headlineEl, next.headline);
      drawDetail(next.detail);
    }
    draw(data);

    return {
      element: root,
      fit() {
        const nameMax = parseFloat(getComputedStyle(root).getPropertyValue('--fs-name-size')) || 92;
        for (const side of ['away', 'home'] as const) {
          const team = current[side];
          const forms = [team.name, team.shortName ?? '', team.abbrev];
          // A long name may take a second line before it shrinks.
          fitSlot(
            ui[side].name,
            forms,
            { maxPx: nameMax, minPx: 40, maxLines: 2 },
            ctx.log,
            `${team.name} name`,
          );
        }
        // A three-digit score shrinks to stay inside its pane.
        const scoreMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--fs-score-size')) || 380;
        for (const side of ['away', 'home'] as const) {
          const score = current[side].score;
          if (!ui[side].score.hidden && score !== null) {
            fitSlot(
              ui[side].score,
              [String(score)],
              { maxPx: scoreMax, minPx: 160 },
              ctx.log,
              'Score',
            );
          }
        }
        // One word stays on one line and shrinks; a phrase may take two lines.
        statusEl.style.whiteSpace = /\s/.test(current.statusLabel) ? 'normal' : 'nowrap';
        const statusMax =
          parseFloat(getComputedStyle(root).getPropertyValue('--fs-status-size')) || 60;
        fitSlot(
          statusEl,
          [current.statusLabel],
          { maxPx: statusMax, minPx: 28, maxLines: 2 },
          ctx.log,
          'Status',
        );
        fitHeadline(headlineEl, current.headline, ctx);
        const [day, ...rest] = (current.detail ?? '').split('\n');
        if (day?.trim())
          fitSlot(dayEl, [day.trim()], { maxPx: 24, minPx: 16, maxLines: 2 }, ctx.log, 'Date');
        if (rest.join(' ').trim())
          fitSlot(
            venueEl,
            [rest.join(' ').trim()],
            { maxPx: 24, minPx: 16, maxLines: 3 },
            ctx.log,
            'Venue',
          );
      },
      update(next) {
        draw(next);
        this.fit();
      },
    };
  },
};
