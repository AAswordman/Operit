import { bridge } from '../bridge.ts';
import { el } from '../sketch/svg.ts';
import { scrub } from '../interact/scrub.ts';
import { count, calendar, peakHour } from './numbers.ts';
import { dateKey, localDate, localTime, pad2, percentText } from '../data/format.ts';
import { monthDay } from '../data/dates.ts';
import type { UserReport } from '../data/types.ts';
import { button, iconButton, note, sub, chapter, smallPrint } from './reading.ts';

export const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
export const peakIndex = (values: readonly number[]) => values.indexOf(Math.max(...values));

/** 连续柱的指针与键盘共用一次选择。读数行直接显示光标所在的原始值。 */
export function columns(
  values: readonly number[],
  name: (i: number) => string,
  read: (i: number) => string,
  kind: 'months' | 'hours',
  change?: (index: number) => void,
) {
  const group = el('div', `bands ${kind}`);
  const readout = el('output', 'chart-read');
  readout.setAttribute('aria-live', 'polite');
  const track = el('div', 'bars');
  const max = Math.max(1, ...values);
  const peak = peakIndex(values);
  const buttons = values.map((n, i) => {
    const fill = el('i');
    fill.style.height = `${(100 * n) / max}%`;
    const b = el('button', 'band', [
      el('span', 'band-mark', [fill]),
      el('span', 'band-label', [kind === 'months' ? name(i).replace(' 月', '') : i % 4 === 0 ? pad2(i) : '']),
    ]);
    b.type = 'button';
    b.setAttribute('aria-label', `${name(i)} ${read(i)}`);
    b.classList.toggle('high', peak === i && n > 0);
    return b;
  });
  const select = (i: number) => {
    readout.replaceChildren(el('strong', '', [name(i)]), el('span', '', [read(i)]));
    buttons.forEach((b, k) => b.setAttribute('aria-pressed', String(k === i)));
  };
  track.append(...buttons);
  scrub(track, buttons, (i) => {
    bridge.haptic('tick');
    select(i);
    change?.(i);
  });
  select(peak);
  group.append(readout, track);
  return { group, select, track };
}

export function heatmap(data: number[][]) {
  const grid = el('div', 'heatmap');
  const peak = Math.max(...data.flat());
  const readout = el('output', 'chart-read');
  const cells: HTMLButtonElement[] = [];
  grid.append(el('span'));
  for (let h = 0; h < 24; h++) grid.append(el('span', '', [h % 4 === 0 ? pad2(h) : '']));
  data.forEach((hours, day) => {
    grid.append(el('span', 'day-label', [weekdays[day]]));
    const line = el('div', 'hours-row');
    const buttons = hours.map((n, h) => {
      const b = el('button', 'heat');
      b.type = 'button';
      b.setAttribute('aria-label', `周${weekdays[day]} ${pad2(h)} 时，${n} 次提交`);
      b.style.setProperty('--amount', String(Math.sqrt(n / Math.max(1, peak))));
      cells.push(b);
      return b;
    });
    line.append(...buttons);
    scrub(line, buttons, (h) => choose(day * 24 + h));
    grid.append(line);
  });
  function choose(i: number) {
    const day = Math.floor(i / 24),
      hour = i % 24;
    cells.forEach((b, k) => b.setAttribute('aria-pressed', String(i === k)));
    readout.replaceChildren(
      el('strong', '', [`周${weekdays[day]}  ${pad2(hour)}:00 – ${pad2(hour)}:59`]),
      el('span', '', [`${count(data[day][hour])} 次提交`]),
    );
  }
  choose(data.flat().indexOf(peak));
  return chapter(
    sub('一周的灯火', '北京时间'),
    readout,
    grid,
    smallPrint('每行代表一天，颜色越深，提交越多。点格子或横滑查看时段。', 'clock'),
  );
}

export function clockChart(user: UserReport, selected: number, change: (i: number) => void) {
  const { hours, messages } = user;
  const peak = peakHour(hours.byHour);
  const chart = columns(
    hours.byHour,
    (i) => `${pad2(i)}:00 – ${pad2(i)}:59`,
    (i) => `${count(hours.byHour[i])} 条 · ${percentText(hours.byHour[i], messages.user)}`,
    'hours',
    change,
  );
  chart.select(selected);
  const parts = el('div', 'time-zones');
  const distribution = el('div', 'time-spectrum');
  for (const [k, name] of ['凌晨', '上午', '下午', '夜晚'].entries()) {
    const n = hours.byHour.slice(k * 6, k * 6 + 6).reduce((s, v) => s + v, 0);
    const label = el('div', 'time-part', [
      el('span', '', [name]),
      el('strong', '', [percentText(n, messages.user)]),
      el('small', '', [`${pad2(k * 6)} – ${pad2(k * 6 + 6)} 时`]),
    ]);
    const seg = el('i');
    seg.style.flexGrow = String(n);
    distribution.append(seg);
    parts.append(label);
  }
  const sections = [
    chapter(
      sub('一天里的消息', '本地时间'),
      chart.group,
      smallPrint('轻点或划过柱形，读出该小时发出的消息和占比。', 'clock'),
    ),
    chapter(sub('昼夜分布', `共 ${count(messages.user)} 条`), distribution, parts),
  ];
  if (hours.latestNight !== null) {
    const { hour, minute } = localTime(hours.latestNight);
    sections.push(
      chapter(
        sub('凌晨的最后一句', monthDay(localDate(hours.latestNight))),
        note(`在零点至清晨五点之间，最晚的一条消息发于 ${pad2(hour)}:${pad2(minute)}。`),
      ),
    );
  }
  return { sections, peak };
}

export function almanac(user: UserReport, back: () => void) {
  const { days, peak, pause, reunion } = calendar(user);
  const max = Math.max(1, days[peak].messages);
  let current = peak;
  const grid = el('div', 'month-grid');
  const selected = el('output', 'selected-day');
  const caption = el('strong');
  const prev = iconButton('back', '上个月', () => month(-1));
  const next = iconButton('next', '下个月', () => month(1));
  const controls = el('div', 'calendar-controls', [prev, caption, next]);
  const jump = el('div', 'inline-actions', [button('消息最多的一天', () => select(peak))]);
  const streak = user.activity.longestStreak;
  const cursor = el('input', 'day-cursor');
  cursor.type = 'range';
  cursor.min = '0';
  cursor.max = String(days.length - 1);
  cursor.setAttribute('aria-label', '回看日期');
  cursor.addEventListener('input', () => select(cursor.valueAsNumber));
  if (pause > 0) jump.append(button('重逢的日子', () => select(reunion)));
  if (streak !== null)
    jump.append(
      button('最长连续对话', () => select(days.findIndex((d) => dateKey(d.date) === dateKey(localDate(streak.start))))),
    );
  const columnsByMonth = Array.from(
    { length: days[days.length - 1].date.month },
    (_, k) => days.filter((d) => d.date.month === k + 1 && d.messages > 0).length,
  );
  const months = columns(
    columnsByMonth,
    (i) => `${i + 1} 月`,
    (i) => `${columnsByMonth[i]} 天有对话`,
    'months',
    (i) => jumpToMonth(i + 1),
  );
  const buttons = days.map((day, i) => {
    const b = button(String(day.date.day), () => select(i), 'date-tile');
    b.setAttribute('aria-label', `${monthDay(day.date)}，${day.messages} 条消息`);
    b.style.setProperty('--amount', String(Math.sqrt(day.messages / max)));
    if (day.messages) b.classList.add('with-entry');
    return b;
  });
  function jumpToMonth(m: number) {
    const active = days.filter((d) => d.date.month === m);
    if (!active.length) return;
    const busiest = active.reduce((a, b) => (a.messages >= b.messages ? a : b));
    select(days.indexOf(busiest));
  }
  function month(step: number) {
    jumpToMonth(days[current].date.month + step);
  }
  function select(i: number) {
    const day = days[i],
      m = day.date.month;
    if (!grid.childElementCount || days[current].date.month !== m) {
      const start = days.findIndex((d) => d.date.month === m);
      const first = days[start].date;
      const gap = (new Date(Date.UTC(first.year, m - 1, first.day)).getUTCDay() + 6) % 7;
      grid.replaceChildren(...weekdays.map((name) => el('span', 'weekday', [name])));
      for (let j = 0; j < gap; j++) grid.append(el('i'));
      days.forEach((d, k) => {
        if (d.date.month === m) grid.append(buttons[k]);
      });
      caption.textContent = `${day.date.year} 年 ${m} 月`;
      prev.disabled = m === days[0].date.month;
      next.disabled = m === days[days.length - 1].date.month;
    }
    buttons[current].setAttribute('aria-pressed', 'false');
    current = i;
    buttons[current].setAttribute('aria-pressed', 'true');
    cursor.value = String(i);
    cursor.style.setProperty('--day', (100 * i) / Math.max(1, days.length - 1) + '%');
    const tokens = day.tokens > 0 ? ` · ${count(day.tokens)} Token` : '';
    const value = `${count(day.messages)} 条消息${tokens}`;
    selected.replaceChildren(el('strong', '', [monthDay(day.date)]), el('span', '', [value]));
    cursor.setAttribute('aria-valuetext', monthDay(day.date) + ' ' + value);
    months.select(m - 1);
  }
  select(peak);
  const sections = [
    chapter(controls, grid, selected, cursor, jump),
    chapter(sub('每月对话天数', '点月份切换'), months.group, button('回到所选月份', back)),
  ];
  if (streak !== null)
    sections.push(
      chapter(
        sub('连在一起的日子', `${streak.days} 天`),
        note(`从 ${monthDay(localDate(streak.start))} 到 ${monthDay(localDate(streak.end))}，你每天都来过。`),
      ),
    );
  if (pause > 0)
    sections.push(
      smallPrint(
        `最长的一次停顿，隔了 ${pause} 个没有消息的日子。${monthDay(days[reunion].date)}，你又来了。`,
        'calendar',
      ),
    );
  sections.push(smallPrint('山脊上的每盏灯代表有对话的一天。山势取当天与前后各两天的加权平均，越靠近当天权重越高。'));
  return { sections, series: days.map((day) => day.messages) };
}
