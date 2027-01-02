import { logbook } from '../film/logbook.ts';
import { dateAt, lastDate, monthDay, releasesIn } from '../data/dates.ts';
import { compactCount, daysBetween, localDate, percentText } from '../data/format.ts';
import type { ProjectReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import { count, stampDate, type Observations } from './numbers.ts';
import { columns, heatmap, peakIndex } from './charts.ts';
import { chapter, segments, smallPrint, rank, stats, sub, type Reader } from './reading.ts';

export function projectArchive(reader: Reader, p: ProjectReport, stars: Observations) {
  const { commits, codeFrequency, market, contributors, releases } = p;
  const last = lastDate(p.window);
  const cutoff = monthDay(last);
  const collected = stampDate(localDate(p.generatedAt));
  function updates() {
    const list = releasesIn(p, p.window);
    const days = daysBetween(localDate(p.window.start), last) + 1;
    const n = list.length + releases.patchCount;
    const strip = el('ol', 'chronicle');
    list.forEach((r, i) => {
      const item = el('li', 'release-entry', [el('time', '', [monthDay(r.date)]), el('strong', '', [r.tag])]);
      if (i > 0) {
        const distance = daysBetween(list[i - 1].date, r.date);
        item.append(el('small', '', [distance > 0 ? `相隔 ${distance} 天` : '同日发布']));
      } else item.append(el('small', '', ['本年首版']));
      strip.append(item);
    });
    const patches = releases.patchByMonth.slice(0, last.month);
    const figures = stats(
      ['正式版', count(list.length)],
      ['补丁', count(releases.patchCount)],
      ['平均每次更新', n ? `${(days / n).toFixed(1)} 天` : '—'],
    );
    const sections: HTMLElement[] = [figures];
    if (p.year === 2026) {
      const milestones = el('ol', 'milestone-notes');
      for (const { month, title, line } of logbook) {
        if (month <= last.month)
          milestones.append(
            el('li', '', [
              el('time', '', [month + ' 月']),
              el('div', '', [el('strong', '', [title]), el('p', '', [line])]),
            ]),
          );
      }
      sections.push(chapter(sub('从问答到一起动手', '按代码提交月份'), milestones));
    }
    if (list.length) sections.push(chapter(sub('正式发布时间线', '北京时间'), strip));
    if (releases.patchCount)
      sections.push(
        chapter(
          sub('补丁节奏', '按月'),
          columns(
            patches,
            (i) => `${i + 1} 月`,
            (i) => `${count(patches[i])} 个补丁`,
            'months',
          ).group,
        ),
      );
    reader.show(
      { motif: 'gate', title: '版本之路', value: count(n), unit: '次更新', series: list.map((r) => r.date.month) },
      ...sections,
      smallPrint(`统计至 ${cutoff}。平均频率按统计期天数除以所有更新次数计算。`),
    );
  }
  function authors() {
    const people = el('ul', 'names');
    const newcomers = new Map(contributors.newcomers.map((m) => [m.login.toLowerCase(), m.firstCommitAt]));
    const total = contributors.total;
    const counter = el('p', 'name-count');
    const names = contributors.logins.slice().sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
    const search = el('input', 'people-search');
    search.type = 'search';
    search.setAttribute('aria-label', '按 GitHub 账号查找');
    search.placeholder = '搜索 GitHub 账号';
    let onlyNew = false;
    function refresh() {
      const query = search.value.trim().toLowerCase();
      people.replaceChildren();
      for (const login of names) {
        const key = login.toLowerCase(),
          first = newcomers.get(key);
        if (!key.includes(query) || (onlyNew && first === undefined)) continue;
        const item = el('li', 'signature', [
          el('i', 'monogram', [login.charAt(0).toUpperCase()]),
          el('span', '', ['@' + login]),
        ]);
        if (first !== undefined) item.append(el('small', '', [`${monthDay(dateAt(first, p.window.timeZone))} 首次提交`]));
        people.append(item);
      }
      counter.textContent = people.childElementCount
        ? `${people.childElementCount} 位贡献者 · 按账号字母顺序`
        : '没有匹配的账号';
    }
    search.addEventListener('input', refresh);
    const tabs = segments(['全部', `今年加入 · ${newcomers.size}`], (i) => {
      onlyNew = i === 1;
      refresh();
    });
    refresh();
    reader.show(
      {
        motif: 'lights',
        title: '共同署名',
        value: count(total),
        unit: '位贡献者',
        series: contributors.logins.map(() => 1),
      },
      stats(
        ['合并 PR', count(p.pullRequests.merged)],
        ['新建 Issue', count(p.issues.opened)],
        ['关闭 Issue', count(p.issues.closed)],
      ),
      chapter(
        sub('写下第一笔的人'),
        smallPrint(
          `今年有 ${newcomers.size} 位新贡献者，其中 ${stars.firstFans} 位在首次提交前就点亮了星标。按快照留存的星标统计，同日不计。`,
          'star',
        ),
        tabs,
        search,
        counter,
        people,
      ),
    );
  }
  function bazaar() {
    const series = Object.values(market.newEntries);
    const total = series.reduce((sum, v) => sum + v, 0);
    const originals = Object.values(market.originals).reduce((sum, v) => sum + v, 0);
    const downloads = market.topEntries.map((item) => ({
      title: item.title,
      label: '@' + item.author,
      value: item.downloads,
      display: `${count(item.downloads)} 次`,
    }));
    const kinds = (
      [
        ['script', '脚本'],
        ['package', '工具包'],
        ['skill', 'Skill'],
        ['mcp', 'MCP'],
      ] as const
    ).map(([key, title]) => ({
      title,
      label: `原创 ${count(market.originals[key])} 件`,
      value: market.newEntries[key],
      display: `${count(market.newEntries[key])} 件`,
    }));
    const parts = [
      stats(
        ['发布者', count(market.publishers)],
        ['今年加入', count(market.newPublishers)],
        ['今年原创', count(originals)],
      ),
      chapter(
        sub('今年新上架', `${count(total)} 件`),
        rank(
          kinds.sort((a, b) => b.value - a.value),
          Math.max(...series),
        ),
      ),
    ];
    if (downloads.length)
      parts.push(chapter(sub('新作下载榜', '累计下载'), rank(downloads, Math.max(...downloads.map((i) => i.value)))));
    reader.show(
      { motif: 'market', title: '沿岸集市', value: compactCount(market.downloads), unit: '次累计下载', series },
      ...parts,
      smallPrint(
        `${collected} 采集的公开作品累计下载 ${count(market.downloads)} 次。原创数只统计报告期内由作者本人上架的新作品。`,
      ),
    );
  }
  function archive(milestones: boolean) {
    const peak = stars.peak;
    const history = el('ol', 'chronicle');
    const awards = stars.history.filter(
      (d) => d.value > 0 && (d === peak || Math.floor(d.total / 1000) > Math.floor((d.total - d.value) / 1000)),
    );
    for (const day of awards) {
      const notes: string[] = [];
      const first = 1000 * (Math.floor((day.total - day.value) / 1000) + 1);
      for (let n = first; n <= day.total; n += 1000) notes.push(`累计达到 ${count(n)} 颗`);
      if (day === peak) notes.push(`单日最高，新增 ${count(peak.value)} 颗`);
      const label = notes.join(' · ');
      history.append(el('li', 'moment-entry', [el('time', '', [monthDay(day.date)]), el('strong', '', [label])]));
    }
    const series = stars.months.map((m) => m.to - m.from);
    const chart = columns(
      series,
      (i) => `${i + 1} 月`,
      (i) => `+${count(series[i])} · 累计 ${count(stars.months[i].to)}`,
      'months',
      (i) => {
        caption.textContent = stars.months[i].caption;
      },
    );
    const caption = document.createTextNode(stars.months[peakIndex(series)].caption);
    const months = chapter(sub('逐月点亮', '新增与累计'), chart.group, smallPrint(caption, 'star'));
    const dates = chapter(sub('星标里程碑', '按留存名单'), history);
    const facts = stats(
      ['年初星标', count(p.stars.atStart)],
      ['年内新增', '+' + count(p.stars.atEnd - p.stars.atStart)],
      milestones ? ['期末星标', count(p.stars.atEnd)] : ['最长连续', `${stars.streak} 天`],
    );
    const contents = history.childElementCount ? (milestones ? [dates, months] : [months, dates]) : [months];
    if (milestones && stars.streak > 0) {
      let run = 0;
      const end = stars.history.findIndex((d) => {
        run = d.value > 0 ? run + 1 : 0;
        return run === stars.streak;
      });
      const start = end - stars.streak + 1;
      const earned = stars.history.slice(start, end + 1).reduce((n, d) => n + d.value, 0);
      const interval = `${monthDay(stars.history[start].date)} 至 ${monthDay(stars.history[end].date)}`;
      contents.unshift(smallPrint(`${interval}，每天都有人点亮星标。这段时间共留下 ${count(earned)} 颗。`, 'calendar'));
    }
    reader.show(
      {
        motif: milestones ? 'orbit' : 'stars',
        title: milestones ? '星光接力' : '星光档案',
        value: milestones ? count(stars.streak) : count(p.stars.atEnd),
        unit: milestones ? '天连续收星' : '颗留存星标',
        series: milestones ? stars.history.map((d) => d.value) : series,
      },
      facts,
      ...contents,
      smallPrint(`统计至 ${cutoff}，仅包含 ${collected} 采集时仍保留的星标。日期按北京时间换算。`),
    );
  }
  return {
    commits() {
      const data = commits.byMonth.slice(0, last.month);
      const series = columns(
        data,
        (i) => `${i + 1} 月`,
        (i) => `${count(data[i])} 次提交 · ${percentText(data[i], commits.total)}`,
        'months',
      );
      reader.show(
        { motif: 'town', title: '代码之城', value: count(commits.total), unit: '次提交', series: data },
        stats(
          ['新增代码行', '+' + compactCount(codeFrequency.additions)],
          ['删除代码行', '−' + compactCount(codeFrequency.deletions)],
        ),
        chapter(
          sub('每月亮灯数', '主分支'),
          series.group,
          smallPrint(
            `${monthDay(localDate(commits.busiestDay.date))} 是最忙的一天，写下 ${commits.busiestDay.count} 次提交。`,
            'calendar',
          ),
        ),
        heatmap(commits.weekdayHour),
        smallPrint(
          `截至 ${cutoff}，按作者提交时间统计，已排除合并提交。其中 ${count(commits.lateNight)} 次发生在凌晨 0 点至 5 点之间。新增 ${count(codeFrequency.additions)} 行，删除 ${count(codeFrequency.deletions)} 行。`,
        ),
      );
    },
    releases: updates,
    authors,
    market: bazaar,
    stars: () => archive(false),
    milestones: () => archive(true),
  };
}
