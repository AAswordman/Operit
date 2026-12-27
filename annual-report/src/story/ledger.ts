import { groupDigits, localDate, money, percentText } from '../data/format.ts';
import type { TokenPeriod, UserReport } from '../data/types.ts';
import { monthDay } from '../data/dates.ts';
import { scrub } from '../interact/scrub.ts';
import { el } from '../sketch/svg.ts';

import { smallPrint, sub } from './reading.ts';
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
  const tabs = el('div', 'tabs');
  const metrics: [Metric, string][] = [
    ['tokens', '用量'],
    ['calls', '调用'],
    ['cost', '花费'],
  ];
  const controls = metrics.map(([key, text]) => {
    const button = el('button', 'tab', [text]);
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
  const summary = el('div', 'ledger-summary');
  const guide = el('div', 'legend');
  const insight = el('p', 'ledger-insight');
  const description = document.createTextNode('');
  const hint = smallPrint(description, 'calendar');
  const missing = el('div', 'ledger-missing');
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
    const hasSplit = tokens.monthDetails.some((m) => m.cacheRate !== null && !m.incomplete && m.cachedInput > 0);
    const mixed = tokens.monthDetails.some((m) => m.incomplete && m.input + m.output > 0);
    const legend: string[][] = [];
    if (metric === 'tokens') {
      if (mixed) legend.push(['tokens', '已知合计']);
      if (tokens.monthDetails.some((m) => !m.incomplete && m.input + m.output > 0)) {
        legend.push(['in', hasSplit ? '其余输入' : '输入']);
        if (hasSplit) legend.push(['cached', '缓存读取']);
        legend.push(['out', '输出']);
      }
      description.textContent = mixed
        ? '横滑选择月份。记录不完整的月份只显示已知合计。'
        : hasSplit
          ? '横滑选择月份。缓存读取是输入的一部分。'
          : '横滑选择月份，点合计查看报告期记录。';
    } else {
      description.textContent =
        metric === 'calls' ? '横滑查看每月的模型调用次数。' : '按当前定价和汇率估算，问号表示缺少定价。';
    }
    guide.replaceChildren(...legend.map(([color, label]) => el('span', color, [el('i'), label])));
    const partial = (metric === 'tokens' && period.incomplete) || (metric === 'cost' && period.cost.unpricedRequests > 0);
    const unknownTotal =
      (metric === 'tokens' && tokens.incomplete && !tokens.total) || (metric === 'cost' && !priced(tokens));
    chart.hidden = unknownTotal;
    missing.hidden = !unknownTotal;
    hint.hidden = unknownTotal;
    guide.hidden = unknownTotal || !legend.length;
    if (unknownTotal) {
      const count = groupDigits(period.requests);
      const copy =
        metric === 'cost'
          ? `这 ${count} 次调用都缺少价格信息，暂时算不出花费。`
          : `这 ${count} 次调用没有 Token 记录，不能据此计算输入和输出。`;
      const switchToCalls = el('button', 'action', ['查看调用次数']);
      switchToCalls.type = 'button';
      switchToCalls.addEventListener('click', () => controls[1].click());
      missing.replaceChildren(el('p', 'note', [copy]), switchToCalls);
    }
    const headingText = `${label} · ${partial && !unknownTotal ? '已知' : ''}${unit}`;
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
    const usage = (value: number) => (period.incomplete && value === 0 ? '未记录' : groupDigits(value));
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
      lines.push(`调用记录始于 ${monthDay(localDate(tokens.coverageStart))}`);
    }
    if (month !== null) {
      const model = tokens.monthDetails[month].leadingModel;
      if (model !== null) lines.push(`已知用量最多的模型 · ${model}`);
    }
    insight.hidden = true;
    if (days.length > 0) {
      lines.push(`${prefix}单日最高 · ${monthDay(localDate(days[0].date))} 用了 ${groupDigits(days[0].tokens)}`);
      if (
        metric === 'tokens' &&
        !period.incomplete &&
        total > 0 &&
        days.reduce((sum, day) => sum + day.tokens, 0) === total
      ) {
        let sum = 0;
        let n = 0;
        while (sum < total / 2) sum += days[n++].tokens;
        insight.textContent = `用量最高的 ${n} 天，占了这段时间的 ${percentText(sum, total)}。`;
        insight.hidden = false;
      }
    }
    // 月与月的比较只用两边都有完整记录的值，未知的花费不能按零处理。
    const complete = (m: TokenPeriod) =>
      metric === 'tokens' ? !m.incomplete : metric === 'cost' ? m.cost.unpricedRequests === 0 : true;
    if (month !== null && month > 0) {
      const before = tokens.monthDetails[month - 1];
      const prev = metricValue(before, tokens.byMonth[month - 1]);
      const measuredChange = metricValue(period, total) - prev;
      const diff = metric === 'cost' ? Number(measuredChange.toFixed(2)) : measuredChange;
      if (prev > 0 && complete(period) && complete(before) && period.requests > 0) {
        const delta =
          metric === 'cost'
            ? money(Math.abs(diff), currency)
            : groupDigits(Math.abs(diff)) + (metric === 'calls' ? ' 次' : ' Token');
        insight.textContent =
          diff === 0
            ? `与 ${month} 月的${unit}相同。`
            : `比 ${month} 月${diff > 0 ? '多' : '少'} ${delta}，${diff > 0 ? '增加' : '减少'} ${percentText(Math.abs(diff), prev)}。`;
        insight.hidden = false;
      }
    }
    if (insight.hidden && peak > 0) {
      const i = tokens.monthDetails.findIndex((m, i) => metricValue(m, tokens.byMonth[i]) === peak);
      const amount = metricValue(tokens, tokens.total);
      if (amount > 0 && month === null) {
        const shown =
          metric === 'cost' ? money(peak, currency) : groupDigits(peak) + (metric === 'calls' ? ' 次' : ' Token');
        insight.textContent = `${i + 1} 月${partial ? '已知' : ''}${unit}最多，达到 ${shown}，占${partial ? '已知' : ''}总量的 ${percentText(peak, amount)}。`;
        insight.hidden = false;
      }
    }
    if (period.incomplete && tokens.total > 0) lines.push('部分调用缺少用量，仅统计有记录的部分');

    summary.replaceChildren(...lines.map((line) => smallPrint(line, 'chart')));
    summary.hidden = !lines.length;
  }

  paint();
  return el('div', 'ledger', [
    el('div', 'ledger-head', [tabs, year]),
    heading,
    chart,
    missing,
    guide,
    hint,
    insight,
    sub('期间明细'),
    receipt,
    summary,
  ]);
}
