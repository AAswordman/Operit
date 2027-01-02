import type { ProjectReport, ReportWindow, UserReport } from './types.ts';
import { dateKey, daysBetween, localDate, type LocalDate } from './format.ts';

/** ISO 已带本地偏移。只有午夜的右端点要跨到前一个日历日。 */
export function lastDate(window: ReportWindow): LocalDate {
  const date = localDate(window.end);
  if (!/T00:00(?::00(?:\.0+)?)?(?:Z|[+-])/.test(window.end)) return date;
  return localDate(new Date(Date.UTC(date.year, date.month - 1, date.day - 1)).toISOString());
}

export function togetherDays(user: UserReport): number {
  // 新年才安装或重装的手机也能打开上一年的手记。
  return Math.max(0, daysBetween(localDate(user.install.firstInstallAt), lastDate(user.window)) + 1);
}

export function monthDay(date: LocalDate): string {
  return `${date.month} 月 ${date.day} 日`;
}

/** 同一版在项目篇和本地日历上可能属于不同日期。 */
export function dateAt(instant: string, zone: string): LocalDate {
  // Android 的固定偏移 ZoneId 也可能写作 GMT+08:00。命名时区按发布日应用夏令时。
  const fixed = /^(?:GMT|UTC|UT)?([+-])(\d{2}):(\d{2})$/.exec(zone);
  if (fixed !== null) {
    const minutes = (Number(fixed[2]) * 60 + Number(fixed[3])) * (fixed[1] === '+' ? 1 : -1);
    return localDate(new Date(Date.parse(instant) + minutes * 60_000).toISOString());
  }
  const format = new Intl.DateTimeFormat('en-US', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: zone });
  const parts = format.formatToParts(new Date(instant));
  const read = (type: 'year' | 'month' | 'day') => {
    const part = parts.find((item) => item.type === type);
    if (part === undefined) throw new Error(`缺少日期字段 ${type}`);
    return Number(part.value);
  };
  return { year: read('year'), month: read('month'), day: read('day') };
}

export function releasesIn(project: ProjectReport, window: ReportWindow) {
  const start = Date.parse(window.start);
  const end = Date.parse(window.end);
  return project.releases.formal
    .filter((release) => {
      const instant = Date.parse(release.publishedAt);
      return instant >= start && instant < end;
    })
    .map((release) => {
      const date = dateAt(release.publishedAt, window.timeZone);
      return { tag: release.tag, date, key: dateKey(date) };
    });
}
