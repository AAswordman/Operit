import { groupDigits, localDate, money, percentText } from '../data/format.ts';
import type { TokenPeriod, UserReport } from '../data/types.ts';
import { monthDay } from '../data/dates.ts';
import { scrub } from '../interact/scrub.ts';
import { el } from '../sketch/svg.ts';

import { bridge } from '../bridge.ts';

type Metric = 'tokens' | 'calls' | 'cost';

function entry(label: string, text: string, kind = ''): HTMLElement {
  return el('div', `ledger-entry ${kind}`, [el('span', '', [label]), el('strong', '', [text])]);
}

function priced({ requests, cost }: TokenPeriod): boolean {
  return requests > cost.unpricedRequests || cost.known > 0;
}

/** 缓存读取是输入的一部分。用量不完整的月份只画已知合计，不按未知占比分摊。 */
function strands(period: TokenPeriod, metric: Metric): HTMLElement[] {
  if (metric !== 'tokens' || period.incomplete) return [el('i', `strand ${metric}`)];
  const total = period.input + period.output;
  if (total === 0) return [];
  const segment = (kind: string, amount: number) => {
    const item = el('i', `strand ${kind}`);
    item.style.flexGrow = String(amount / total);
    return item;
  };
  const output = segment('out', period.output);
  if (period.cacheRate === null) return [output, segment('in', period.input)];
  return [output, segment('in', period.input - period.cachedInput), segment('cached', period.cachedInput)];
}

export function ledger(user: UserReport, change: (index: number | null) => void) {
  const { tokens, activity } = user;
  let metric: Metric = tokens.total === 0 && tokens.incomplete ? 'calls' : 'tokens';
  let month: number | null = null;
  const year = el('button', 'ledger-year', ['合计']);
  year.type = 'button';
  year.addEventListener('click', () => choose(null));
  const tabs = el('div', 'journal-tabs');
  const metrics: [Metric, string][] = [
    ['tokens', '用量'],
    ['calls', '调用'],
    ['cost', '花费'],
  ];
  const controls = metrics.map(([key, text]) => {
    const button = el('button', '', [text]);
    button.type = 'button';
    button.addEventListener('click', () => {
      if (metric === key) return;
      metric = key;
      bridge.haptic('tick');
      paint();
    });
    tabs.append(button);
    return button;
  });
  const heading = el('div', 'ledger-heading');
  heading.setAttribute('aria-live', 'polite');
  const chart = el('div', 'ledger-chart');
  const receipt = el('div', 'ledger-receipt');
  const summary = el('p', 'caption ledger-summary');
  const insight = el('p', 'ledger-insight');
  const bars = tokens.monthDetails.map(() => el('span', 'ledger-bar'));
  const months = tokens.monthDetails.map((period, i) => {
    const column = el('button', 'ledger-month', [
      el('span', 'ledger-column', [bars[i]]),
      el('span', '', [String(i + 1)]),
    ]);
    column.type = 'button';
    column.disabled = period.requests === 0;
    return column;
  });
  chart.append(...months);
  scrub(chart, months, (i) => choose(i));
  function choose(index: number | null) {
    if (month === index) return;
    bridge.haptic('tick');
    month = index;
    change(month);
    paint();
  }

  function metricValue(period: TokenPeriod, total: number): number {
    if (metric === 'cost') return period.cost.known;
    if (metric === 'calls') return period.requests;
    return total;
  }
  function valueText(period: TokenPeriod, total: number): string {
    if (metric === 'cost') return priced(period) ? money(period.cost.known, period.cost.currency) : '缺少定价';
    if (metric === 'calls') return `${groupDigits(period.requests)} 次`;
    if (total === 0 && period.incomplete) return '用量不详';
    return groupDigits(total);
  }

  function paint() {
    const period = month === null ? tokens : tokens.monthDetails[month];
    const total = month === null ? tokens.total : tokens.byMonth[month];
    const label = month === null ? '报告期' : `${month + 1} 月`;
    const unit = metric === 'tokens' ? 'Token' : metric === 'calls' ? '模型调用' : '花费';
    const partial = (metric === 'tokens' && period.incomplete) || (metric === 'cost' && period.cost.unpricedRequests > 0);
    const headingText = `${label}${partial ? '已知' : ''}${unit}`;
    heading.replaceChildren(el('span', '', [headingText]), el('strong', '', [valueText(period, total)]));
    controls.forEach((button, i) => button.setAttribute('aria-pressed', String(metric === metrics[i][0])));
    const peak = Math.max(...tokens.monthDetails.map((m, i) => metricValue(m, tokens.byMonth[i])));
    year.setAttribute('aria-pressed', String(month === null));
    months.forEach((button, i) => {
      const item = tokens.monthDetails[i];
      const amount = tokens.byMonth[i];
      const value = metricValue(item, amount);
      const bar = bars[i];
      const unknown = (metric === 'cost' && !priced(item)) || (metric === 'tokens' && item.incomplete && amount === 0);
      button.setAttribute('aria-label', `${i + 1} 月 ${button.disabled ? '无调用记录' : valueText(item, amount)}`);
      button.setAttribute('aria-pressed', String(i === month));
      bar.style.height = peak > 0 ? `${(value / peak) * 100}%` : '0';
      bar.classList.toggle('is-unknown', !button.disabled && unknown);
      bar.replaceChildren(...strands(item, metric));
    });
    const { known, currency, unpricedRequests } = period.cost;
    const cache = period.cacheRate === null ? '缓存读取记录' : `其中缓存读取 · ${percentText(period.cacheRate, 1)}`;
    const cacheText =
      period.cacheRate === null && period.cachedInput === 0 ? '占比不详' : groupDigits(period.cachedInput);
    const prefix = period.incomplete ? '已知' : '';
    const usage = (value: number) => (period.incomplete && value === 0 ? '无已知用量' : groupDigits(value));
    receipt.replaceChildren(
      entry(`${prefix}输入`, usage(period.input), 'in'),
      entry(cache, cacheText, 'cached'),
      entry(`${prefix}输出`, usage(period.output), 'out'),
      entry('调用次数', groupDigits(period.requests), 'calls'),
    );
    if (!period.incomplete && period.requests > 0)
      receipt.append(entry('平均每次用量', groupDigits(total / period.requests)));
    if (priced(period)) receipt.append(entry('已知花费', money(known, currency)));
    if (unpricedRequests > 0) receipt.append(entry('缺少定价', `${groupDigits(unpricedRequests)} 次`));
    const days = activity.days
      .filter((day) => day.tokens > 0 && (month === null || localDate(day.date).month === month + 1))
      .sort((a, b) => b.tokens - a.tokens);
    const lines: string[] = [];
    if (month === null && tokens.coverageStart !== null) {
      lines.push(`用量记录始于 ${monthDay(localDate(tokens.coverageStart))}`);
    }
    if (month !== null) {
      const model = tokens.monthDetails[month].leadingModel;
      if (model !== null) lines.push(`已知用量最多的模型 · ${model}`);
    }
    insight.hidden = true;
    if (days.length > 0) {
      lines.push(`${prefix}单日最高 · ${monthDay(localDate(days[0].date))} 用了 ${groupDigits(days[0].tokens)}`);
      if (!period.incomplete && total > 0 && days.reduce((sum, day) => sum + day.tokens, 0) === total) {
        let sum = 0;
        let n = 0;
        while (sum < total / 2) sum += days[n++].tokens;
        insight.textContent = `用量最高的 ${n} 天，占了这段时间的 ${percentText(sum, total)}。`;
        insight.hidden = false;
      }
    }
    if (period.incomplete) lines.push('部分调用缺少用量，仅统计有记录的部分');
    if (metric === 'cost') lines.push('按当前定价与汇率计算，不含未定价的调用');
    summary.textContent = lines.join('\n');
  }

  paint();
  return el('div', 'ledger', [
    el('div', 'ledger-head', [tabs, year]),
    heading,
    chart,
    el('div', 'caption ledger-hint', ['划过月份看明细 · 缓存已计入输入']),
    insight,
    receipt,
    summary,
  ]);
}
