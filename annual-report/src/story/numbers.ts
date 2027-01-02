import { dateAt, lastDate, monthDay, releasesIn } from '../data/dates.ts';
import { dateKey, daysBetween, groupDigits, localDate, pad2, type LocalDate } from '../data/format.ts';
import type { ProjectReport, StargazerSnapshot, UserReport } from '../data/types.ts';
import { phase } from '../world/path.ts';

export const count = groupDigits;

export interface StarRange {
  from: number;
  to: number;
  caption: string;
}

export function observations(project: ProjectReport, stars: StargazerSnapshot) {
  const epoch = localDate(stars.epoch);
  const start = localDate(project.window.start);
  const stop = lastDate(project.window);
  const offset = daysBetween(epoch, start);
  const days = Array<number>(daysBetween(start, stop) + 1).fill(0);
  const day = (index: number) =>
    localDate(new Date(Date.UTC(epoch.year, epoch.month - 1, epoch.day + index)).toISOString());
  const indices = new Map<string, number>();
  stars.logins.forEach((name, i) => {
    indices.set(name.toLowerCase(), i);
    if (stars.days[i] >= offset) days[stars.days[i] - offset]++;
  });
  let since = 0;
  let streak = 0;
  let accumulated = project.stars.atStart;
  const history = days.map((value, i) => {
    since = value > 0 ? since + 1 : 0;
    streak = Math.max(streak, since);
    accumulated += value;
    return { date: day(i + offset), value, total: accumulated };
  });
  const peak = history.reduce((a, b) => (a.value >= b.value ? a : b));
  const months: StarRange[] = [];
  let n = project.stars.atStart;
  for (const add of project.stars.byMonth.slice(0, stop.month)) {
    const number = months.length + 1;
    const stats = history.filter((d) => d.date.month === number);
    const max = stats.reduce((a, b) => (a.value >= b.value ? a : b));
    const text = max.value === 0 ? '没有新增留存星标' : `${max.date.day} 日最多，共 ${count(max.value)} 颗`;
    months.push({ from: n, to: n + add, caption: `${number} 月 · 新亮起 ${count(add)} 颗，${text}` });
    n += add;
  }
  const milestone = Math.floor(n / 10000) * 10000;
  const firstFans = project.contributors.newcomers.filter((person) => {
    const i = indices.get(person.login.toLowerCase());
    return i !== undefined && stars.days[i] < daysBetween(epoch, dateAt(person.firstCommitAt, project.window.timeZone));
  }).length;
  const at = (t: number) => {
    const index = Math.round(phase(t, 4.36, 4.993) * (history.length - 1));
    return history[index];
  };
  const identity = (login: string) => {
    const index = indices.get(login.toLowerCase());
    if (index === undefined) return null;
    const date = day(stars.days[index]);
    const peers = stars.days.filter((d) => d === stars.days[index]).length - 1;
    return { rank: index + 1, date, peers };
  };
  return { streak, peak, months, history, milestone, firstFans, day, at, identity };
}

export type Observations = ReturnType<typeof observations>;

export function calendar(user: UserReport) {
  const start = localDate(user.window.start);
  const end = lastDate(user.window);
  const first = Date.UTC(start.year, start.month - 1, start.day);
  const byDate = new Map(user.activity.days.map((d) => [d.date, d]));
  const days = Array.from({ length: daysBetween(start, end) + 1 }, (_, i) => {
    const date = localDate(new Date(first + i * 86400000).toISOString());
    const record = byDate.get(dateKey(date));
    return {
      date,
      messages: record === undefined ? 0 : record.messages,
      tokens: record === undefined ? 0 : record.tokens,
    };
  });
  const max = Math.max(...days.map((d) => d.messages));
  let previous = -1;
  let pause = 0;
  let reunion = 0;
  days.forEach((d, i) => {
    if (!d.messages) return;
    if (previous !== -1 && i - previous - 1 > pause) {
      pause = i - previous - 1;
      reunion = i;
    }
    previous = i;
  });
  const peak = days.findIndex((d) => d.messages === max);
  return { days, peak, pause, reunion };
}

export function crossings(project: ProjectReport, user: UserReport) {
  const releases = releasesIn(project, user.window);
  const matches: { date: LocalDate; tags: string[]; messages: number }[] = [];
  for (const d of user.activity.days) {
    if (d.messages <= 0) continue;
    const tags = releases.filter((r) => r.key === d.date).map((r) => r.tag);
    if (tags.length) matches.push({ date: localDate(d.date), messages: d.messages, tags });
  }
  return matches;
}

export function peakHour(hours: number[]) {
  const hour = hours.indexOf(Math.max(...hours));
  const range = `${pad2(hour)}:00 – ${pad2(hour)}:59`;
  const name =
    hour < 5
      ? '深夜哲学家'
      : hour < 9
        ? '晨光探索者'
        : hour < 12
          ? '上午领航员'
          : hour < 14
            ? '午间来客'
            : hour < 18
              ? '午后漫游者'
              : hour < 21
                ? '黄昏诗人'
                : '夜航者';
  return { hour, range, name };
}

export function stampDate(date: LocalDate) {
  return `${date.year} 年 ${monthDay(date)}`;
}
