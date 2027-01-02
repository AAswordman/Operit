import { parseErrorMessage, parsePersonalMarket, parseProjectReport, parseStargazers, parseUserReport } from './parse.ts';
import { lastDate } from './dates.ts';
import { daysBetween, localDate } from './format.ts';
import type { PersonalMarket, ProjectReport, StargazerSnapshot, UserReport } from './types.ts';

// 每一年的项目快照由采集脚本生成并提交进仓库，构建时打包。
const PROJECT_DATA: Record<number, () => Promise<unknown>> = {
  2026: () => import('../../data/project-2026.json').then((module) => module.default),
};

// stargazer 名单由项目星河、贡献者和个人缘分页共用，首次点开时加载。
const STARGAZER_DATA: Record<number, () => Promise<unknown>> = {
  2026: () => import('../../data/stargazers-2026.json').then((module) => module.default),
};

export async function loadProject(year: number): Promise<ProjectReport> {
  const loader = PROJECT_DATA[year];
  if (loader === undefined) throw new Error(`这个版本没有打包 ${year} 年的项目数据`);
  const report = parseProjectReport(await loader());
  if (report.year !== year) throw new Error(`项目数据年份不符：期望 ${year}，实际 ${report.year}`);
  const { atStart, atEnd, byMonth } = report.stars;
  const counts = [atStart, atEnd, ...byMonth];
  if (
    counts.some((n) => !Number.isSafeInteger(n) || n < 0) ||
    atStart + byMonth.reduce((sum, n) => sum + n, 0) !== atEnd
  ) {
    throw new Error('项目快照中的年初星数、逐月新增与截止星数不一致');
  }
  return report;
}

const stargazers = new WeakMap<ProjectReport, Promise<StargazerSnapshot>>();

export function loadStargazers(project: ProjectReport): Promise<StargazerSnapshot> {
  const current = stargazers.get(project);
  if (current !== undefined) return current;
  const loading = readStargazers(project);
  stargazers.set(project, loading);
  return loading;
}

/** 快照与名单分包加载，逐月比对，避免把不同采集批次的排名解释成同一条时间线。 */
async function readStargazers(project: ProjectReport): Promise<StargazerSnapshot> {
  const { year, repository, stars } = project;
  const loader = STARGAZER_DATA[year];
  if (loader === undefined) throw new Error(`这个版本没有打包 ${year} 年的 stargazer 名单`);
  const snapshot = parseStargazers(await loader());
  const { days, logins } = snapshot;
  if (snapshot.repository !== `${repository.owner}/${repository.name}` || days.length !== stars.atEnd) {
    throw new Error('星标名单与项目快照的仓库或星数不一致');
  }
  if (new Set(logins.map((name) => name.toLowerCase())).size !== logins.length) {
    throw new Error('星标名单中有重复的账号');
  }
  const epoch = localDate(snapshot.epoch);
  const last = daysBetween(epoch, lastDate(project.window));
  if (days.some((day, i) => !Number.isInteger(day) || day < 0 || day > last || (i > 0 && day < days[i - 1]))) {
    throw new Error('星标日期顺序或范围与快照不符');
  }

  let count = 0;
  let expected = stars.atStart;
  for (let month = 0; month <= 12; month++) {
    const stop = daysBetween(epoch, { year, month: month + 1, day: 1 });
    while (count < days.length && days[count] < stop) count++;
    if (month > 0) expected += stars.byMonth[month - 1];
    if (expected !== count) {
      const period = month === 0 ? '年初' : `${month} 月末`;
      throw new Error(`星标快照不一致，${period}累计 ${expected} 颗，名单有 ${count} 颗`);
    }
  }
  return snapshot;
}

async function fetchReportData(path: string): Promise<unknown> {
  const response = await fetch(path, { cache: 'no-store' });
  const body: unknown = await response.json();
  if (!response.ok) throw new Error(parseErrorMessage(body));
  return body;
}

/** 用户数据由原生在本机生成，PathHandler 在采集完成后才响应。 */
export async function loadUser(year: number): Promise<UserReport> {
  const report = parseUserReport(await fetchReportData('/report-data/user.json'));
  if (report.year !== year) throw new Error(`用户数据年份不符：期望 ${year}，实际 ${report.year}`);
  return report;
}

export async function loadPersonalMarket(): Promise<PersonalMarket> {
  return parsePersonalMarket(await fetchReportData('/report-data/market.json'));
}
