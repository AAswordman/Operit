import { groupDigits, localDate, money, percentText } from '../data/format.ts';
import type { TokenPeriod, UserReport } from '../data/types.ts';
import type { SceneSpec } from '../deck/deck.ts';
import { tape } from '../sketch/doodles.ts';
import { pen } from '../sketch/pen.ts';
import { el, svgRoot } from '../sketch/svg.ts';
import { insightScene } from './insight.ts';

function ledgerCover(): SVGSVGElement {
  const art = svgRoot(280, 220);
  art.append(
    pen.rect(56, 25, 172, 178, { seed: 4401, stroke: 'ink', fill: 'lavender', fillStyle: 'hachure', hachureGap: 5 }),
    pen.rect(47, 16, 172, 178, { seed: 4402, stroke: 'ink', fill: 'paper', fillStyle: 'solid' }),
    pen.line(72, 50, 190, 50, { seed: 4403, stroke: 'ink-soft' }),
    pen.line(72, 66, 136, 66, { seed: 4404, stroke: 'pencil' }),
    pen.line(71, 161, 196, 161, { seed: 4405, stroke: 'ink' }),
  );
  [28, 47, 35, 65, 53].forEach((height, i) => {
    art.append(pen.rect(80 + 22 * i, 157 - height, 12, height, {
      seed: 4410 + i, stroke: 'ink', fill: i === 3 ? 'coral' : 'mint', fillStyle: 'solid',
    }));
  });
  art.append(pen.polygon([[101, 12], [167, 6], [171, 27], [104, 30]], { seed: 4420, fill: 'yellow', fillStyle: 'solid', stroke: 'none' }));
  return art;
}

function entry(label: string, text: string): HTMLElement {
  return el('div', 'ledger-entry', [el('span', '', [label]), el('strong', '', [text])]);
}

export function tokenLedgerScene(user: UserReport, kicker: string): SceneSpec {
  const { tokens } = user;
  return insightScene({
    id: 'token-ledger', surface: 'paper', kicker, seed: 4400,
    title: '你的 {{Token}}，\n都花在哪儿了？',
    prompt: '点开用量手账', cover: ledgerCover,
    content() {
      const year = el('button', 'ledger-year', ['全年']);
      const heading = el('strong', 'ledger-heading');
      const chart = el('div', 'ledger-chart');
      const receipt = el('div', 'ledger-receipt sketch-border');
      const summary = el('p', 'caption ledger-summary');
      const peak = Math.max(...tokens.byMonth);
      const months = tokens.byMonth.map((total, index) => {
        const column = el('button', 'ledger-month');
        column.type = 'button';
        column.disabled = tokens.monthDetails[index].requests === 0;
        column.setAttribute('aria-label', `${index + 1} 月用量`);
        const bar = el('span', 'ledger-bar');
        bar.style.height = peak > 0 ? `${total / peak * 100}%` : '0%';
        if (total === peak && peak > 0) bar.classList.add('is-peak');
        column.append(el('span', 'ledger-column', [bar]), el('span', '', [String(index + 1)]));
        column.addEventListener('click', () => select(index));
        return column;
      });
      chart.append(...months);
      year.type = 'button';
      year.addEventListener('click', () => select(null));

      function select(index: number | null): void {
        const period: TokenPeriod = index === null ? tokens : tokens.monthDetails[index];
        const total = index === null ? tokens.total : tokens.byMonth[index];
        const label = index === null ? '全年' : `${index + 1} 月`;
        year.setAttribute('aria-pressed', String(index === null));
        months.forEach((month, i) => month.setAttribute('aria-pressed', String(index === i)));
        heading.textContent = `${label}${period.incomplete ? '已知' : ''}用量 · ${groupDigits(total)}`;
        const rate = period.cacheRate;
        const cache = rate === null ? '缓存读取（已知）' : `缓存读取 · 输入的 ${percentText(rate, 1)}`;
        receipt.replaceChildren(
          tape(60, 14, -5, 4421, 'ledger-tape'),
          entry('输入', groupDigits(period.input)),
          entry('输出', groupDigits(period.output)),
          entry(cache, groupDigits(period.cachedInput)),
          entry('调用次数', groupDigits(period.requests)),
        );
        if (!period.incomplete && period.requests > 0) {
          receipt.append(entry('平均每次用量', groupDigits(total / period.requests)));
        }
        const { known, currency, unpricedRequests } = period.cost;
        if (period.requests > unpricedRequests || known > 0) receipt.append(entry('已知花费', money(known, currency)));
        if (unpricedRequests > 0) receipt.append(entry('缺少定价', `${groupDigits(unpricedRequests)} 次`));

        const lines: string[] = [];
        if (index === null && tokens.coverageStart !== null) {
          const start = localDate(tokens.coverageStart);
          lines.push(`记录始于 ${start.month} 月 ${start.day} 日`);
        }
        if (index !== null) {
          const model = tokens.monthDetails[index].leadingModel;
          if (model !== null) lines.push(`用量最多的模型 · ${model}`);
        }
        let peakDay = '';
        let dayTotal = 0;
        for (const day of user.activity.days) {
          if (index !== null && localDate(day.date).month !== index + 1) continue;
          if (day.tokens > dayTotal) {
            peakDay = day.date;
            dayTotal = day.tokens;
          }
        }
        if (dayTotal > 0) {
          const date = localDate(peakDay);
          lines.push(`单日最高 · ${date.month} 月 ${date.day} 日用了 ${groupDigits(dayTotal)}`);
        }
        if (period.incomplete) lines.push('部分调用缺少用量，只合计有记录的部分');
        summary.textContent = lines.join('\n');
      }

      select(null);
      return el('div', 'ledger', [
        el('div', 'ledger-head', [heading, year]), chart,
        el('div', 'caption ledger-hint', ['点月份看明细，点「全年」看合计']), receipt, summary,
      ]);
    },
  });
}
