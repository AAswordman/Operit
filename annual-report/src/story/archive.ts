import { lastDate, monthDay, releasesIn } from '../data/dates.ts';
import { compactCount, daysBetween, localDate, localTime, pad2, percentText } from '../data/format.ts';
import { loadPersonalMarket } from '../data/load.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import type { World } from '../world/world.ts';
import { ledger } from './ledger.ts';
import { calendar, count, crossings, peakHour, stampDate, type Observations } from './numbers.ts';
import { button, note, rows, sub, type Reader } from './reading.ts';

function heatmap(data: number[][]) {
  const chart = el('div', 'heatmap');
  const names = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const readout = note('点按方格查阅时段');
  const peak = Math.max(1, ...data.flat());
  chart.append(el('span'));
  for (let h = 0; h < 24; h++) chart.append(el('span', '', [h % 4 === 0 ? pad2(h) : '']));
  data.forEach((hours, day) => {
    chart.append(el('span', '', [names[day]]));
    hours.forEach((n, h) => {
      const text = `${names[day]} ${pad2(h)} 时 · ${count(n)} 次提交`;
      const square = button(
        '',
        () => {
          readout.textContent = text;
        },
        'heat',
      );
      square.setAttribute('aria-label', text);
      square.style.setProperty('--value', String(n / peak));
      chart.append(square);
    });
  });
  return el('div', '', [chart, readout]);
}

export function projectArchive(reader: Reader, p: ProjectReport, stars: Observations) {
  const { commits, codeFrequency, market, contributors } = p;
  const cutoff = monthDay(lastDate(p.window));
  return {
    commits() {
      const monthly = rows(
        commits.byMonth.slice(0, lastDate(p.window).month).map((n, i) => [`${i + 1} 月`, `${count(n)} 次`]),
      );
      reader.show(
        '灯火里的代码',
        note(`截至 ${cutoff}，主分支按作者时间统计的非合并提交。每盏窗灯代表一次提交。`),
        rows([
          ['新增代码行', count(codeFrequency.additions)],
          ['删除代码行', count(codeFrequency.deletions)],
          ['凌晨 0 至 5 时', `${count(commits.lateNight)} 次`],
          ['最忙的一天', `${monthDay(localDate(commits.busiestDay.date))} · ${commits.busiestDay.count} 次`],
        ]),
        sub('星期与小时 · 北京时间'),
        heatmap(commits.weekdayHour),
        sub('月度分布'),
        monthly,
      );
    },
    releases() {
      const list = releasesIn(p, p.window);
      const days = daysBetween(localDate(p.window.start), lastDate(p.window)) + 1;
      const n = list.length + p.releases.patchCount;
      const copy = n > 0 ? `统计期内，平均每 ${(days / n).toFixed(1)} 天发布一次更新。` : '统计期内还没有发布记录。';
      reader.show(
        '一座拱门，一个版本',
        note(copy),
        sub('正式版 · 北京时间'),
        rows(list.map((r) => [r.tag, monthDay(r.date)])),
        sub(`补丁版本 · ${count(p.releases.patchCount)} 个`),
        rows(p.releases.patchByMonth.flatMap((v, i): [string, string][] => (v > 0 ? [[`${i + 1} 月`, `${v} 个`]] : []))),
      );
    },
    authors() {
      const names = el('div', 'byline');
      contributors.logins.forEach((name) => names.append(el('span', '', [`@${name}`])));
      reader.show(
        '共同署名',
        note(`${contributors.total} 位贡献者，按账号字母顺序排列。${contributors.newcomers.length} 位在今年第一次提交。`),
        names,
        rows([
          ['合并 PR', count(p.pullRequests.merged)],
          ['新建 Issue', count(p.issues.opened)],
          ['关闭 Issue', count(p.issues.closed)],
        ]),
        note(
          `新贡献者中有 ${stars.firstFans} 位，在首次提交日期之前就点亮了星标。只比较本次快照里的留存星标，同日不计。`,
        ),
      );
    },
    market() {
      const breakdown = market.newEntries;
      const originals = Object.values(market.originals).reduce((sum, v) => sum + v, 0);
      const popular = market.topEntries.map(
        (entry) => [`${entry.title} · @${entry.author}`, `${count(entry.downloads)} 次`] satisfies [string, string],
      );
      reader.show(
        '沿岸集市',
        note(
          `截至 ${cutoff}，${count(market.publishers)} 位发布者的公开作品累计获得 ${count(market.downloads)} 次下载。`,
        ),
        rows([
          ['本年新增发布者', count(market.newPublishers)],
          ['新上架原创条目', count(originals)],
        ]),
        sub('本年上架'),
        rows([
          ['脚本', count(breakdown.script)],
          ['工具包', count(breakdown.package)],
          ['Skill', count(breakdown.skill)],
          ['MCP', count(breakdown.mcp)],
        ]),
        sub('新上架作品中的下载前三'),
        rows(popular),
      );
    },
    stars() {
      const peak = stars.peak;
      const events: HTMLElement[] = [
        note(
          `截至 ${cutoff} 仍保留的星标。年初 ${count(p.stars.atStart)} 颗，期内新增 ${count(p.stars.atEnd - p.stars.atStart)} 颗。`,
        ),
      ];
      if (stars.streak > 0)
        events.push(
          sub(`最长连续 ${stars.streak} 天，每天都有新星`),
          note(`${monthDay(peak.date)} 最多，一天点亮了 ${peak.value} 颗。`),
        );
      if (stars.milestone > p.stars.atStart) {
        const day = stars.history.find((item) => item.total >= stars.milestone);
        if (day) events.push(note(`按留存名单排序，第 ${count(stars.milestone)} 颗星在 ${monthDay(day.date)} 亮起。`));
      }
      reader.show(
        '星光档案',
        ...events,
        rows(stars.months.map((m, i) => [`${i + 1} 月`, `+${count(m.to - m.from)} · 累计 ${count(m.to)}`])),
      );
    },
  };
}

export function personalArchive(reader: Reader, p: ProjectReport, user: UserReport, stars: Observations, world: World) {
  const { conversation, messages, tokens, hours, tools, aiWork, creations } = user;
  const series = calendar(user);
  const meeting = crossings(p, user);
  const localMarket = el('div', '');
  const ask = async () => {
    localMarket.replaceChildren(note('正在读取公开作品…'));
    try {
      const m = await loadPersonalMarket();
      localMarket.replaceChildren(
        rows([
          ['发布作品', count(m.entries)],
          ['累计下载', count(m.downloads)],
          ['收到喜欢', count(m.likes)],
        ]),
        note(m.titles.join('、')),
      );
    } catch (error) {
      console.error('[annual-report] 市场请求失败', error);
      localMarket.replaceChildren(
        note(error instanceof Error ? error.message : String(error)),
        button('重新查询', () => void ask()),
      );
    }
  };
  localMarket.append(button('联网查询我的公开作品', () => void ask()));
  return {
    time() {
      const peak = peakHour(hours.byHour);
      const chart = el('div', 'hour-meter');
      const label = note('');
      const select = (i: number) => {
        label.textContent = `${pad2(i)}:00 – ${pad2(i)}:59 · ${count(hours.byHour[i])} 条 · ${percentText(hours.byHour[i], messages.user)}`;
        Array.from(chart.children).forEach((b, k) => b.setAttribute('aria-pressed', String(i === k)));
      };
      hours.byHour.forEach((n, i) => {
        const b = button('', () => select(i), 'hour');
        b.setAttribute('aria-label', `${i} 时 ${n} 条`);
        const bar = el('i');
        bar.style.height = `${(n / Math.max(...hours.byHour)) * 100}%`;
        b.append(bar);
        chart.append(b);
      });
      select(peak.hour);
      const content: HTMLElement[] = [note('每一格是一小时，按本地时间从零点排到深夜。'), chart, label];
      if (hours.latestNight !== null) {
        const { hour, minute } = localTime(hours.latestNight);
        content.push(
          note(
            `在凌晨 0 至 5 时的消息里，最晚的一条落在 ${monthDay(localDate(hours.latestNight))} ${pad2(hour)}:${pad2(minute)}。`,
          ),
        );
      }
      reader.show('昼夜刻度', ...content);
    },
    calendar() {
      const track = el('div', 'year-dots');
      const selected = note('');
      const cursor = el('input', 'day-cursor');
      cursor.type = 'range';
      cursor.setAttribute('aria-label', '回看日期');
      cursor.min = '0';
      cursor.max = String(series.days.length - 1);
      const max = Math.max(1, ...series.days.map((d) => d.messages));
      const focus = (i: number) => {
        const day = series.days[i];
        cursor.value = String(i);
        selected.textContent =
          `${monthDay(day.date)}  ·  ${count(day.messages)} 条消息` +
          (day.tokens > 0 ? `  ·  ${compactCount(day.tokens)} Token` : '');
        cursor.setAttribute('aria-valuetext', selected.textContent);
        Array.from(track.children).forEach((b, k) => b.classList.toggle('picked', i === k));
      };
      series.days.forEach((d, i) => {
        const b = button('', () => focus(i), 'day-dot');
        b.tabIndex = -1;
        b.setAttribute('aria-label', monthDay(d.date));
        b.style.setProperty('--value', String(Math.sqrt(d.messages / max)));
        track.append(b);
      });
      cursor.addEventListener('input', () => focus(cursor.valueAsNumber));
      focus(series.peak);
      const jump = el('div', 'inline-actions', [button('最热闹的一天', () => focus(series.peak))]);
      const contents: HTMLElement[] = [
        note('每格一天。点亮的格子记录你发出的消息。'),
        track,
        selected,
        cursor,
        jump,
        note(
          '山脊上的灯对应有对话的日子，灯的大小取决于当天的消息量。山势取当天和前后各两天的加权平均，离当天越近，权重越高。',
        ),
      ];
      if (series.pause > 0) {
        jump.append(button('重逢的日子', () => focus(series.reunion)));
        contents.push(
          note(
            `最长的一次停顿，隔了 ${series.pause} 个没有消息的日子。${monthDay(series.days[series.reunion].date)}，你又来了。`,
          ),
        );
      }
      const streak = user.activity.longestStreak;
      if (streak !== null)
        contents.push(
          note(
            `${monthDay(localDate(streak.start))} 至 ${monthDay(localDate(streak.end))}，连续对话 ${streak.days} 天。`,
          ),
        );
      reader.show('日历中的你', ...contents);
    },
    words() {
      const sections: HTMLElement[] = [];
      if (user.firstMessage !== null)
        sections.push(
          sub(`第一句话 · ${stampDate(localDate(user.firstMessage.at))}`),
          note(user.firstMessage.text),
          note(`「${user.firstMessage.chatTitle}」`),
        );
      if (conversation !== null) {
        sections.push(
          sub('文字里的回声'),
          rows([
            ['文字消息', count(conversation.textMessages)],
            ['字符', count(conversation.characters)],
            ['平均每条', `${count(conversation.characters / conversation.textMessages)} 个字符`],
            ['最长的一条', `${count(conversation.longest)} 个字符`],
            [
              '带有问号',
              `${count(conversation.questions)} 条 · ${percentText(conversation.questions, conversation.textMessages)}`,
            ],
          ]),
        );
        if (conversation.phrases.length)
          sections.push(
            sub('反复出现的短句'),
            rows(conversation.phrases.map((phrase) => [phrase.text, `${count(phrase.count)} 次`])),
          );
        sections.push(note('文字分析在本机进行，去除了附件和引用，并剔除可识别的分支继承消息。'));
      }
      sections.push(
        sub('对话记录'),
        rows([
          ['新对话', count(messages.chatsCreated)],
          ['你发出的消息', count(messages.user)],
          ['AI 消息', count(messages.ai)],
          ['重新生成', count(messages.regenerations)],
          ['收藏', count(messages.favorites)],
        ]),
      );
      if (user.longestChat)
        sections.push(note(`消息最多的对话「${user.longestChat.title}」有 ${count(user.longestChat.messages)} 条消息。`));
      if (user.topCharacter)
        sections.push(
          note(
            `和「${user.topCharacter.name}」的 ${count(user.topCharacter.chats)} 段对话，留下了 ${count(user.topCharacter.messages)} 条消息。`,
          ),
        );
      reader.show('本地对话分析', ...sections);
    },
    tokens() {
      const lines: HTMLElement[] = [
        ledger(user, (index) => {
          if (index === null) world.personal?.tokens?.reset();
          else world.personal?.tokens?.select(index);
        }),
      ];
      if (tokens.topModels.length) {
        lines.push(
          sub('模型 · 按已知用量排序'),
          rows(
            tokens.topModels.map((model) => [
              model.model,
              `${count(model.requests)} 次` +
                (model.tokens > 0
                  ? ` · ${compactCount(model.tokens)} Token · ${percentText(model.tokens, tokens.total)}`
                  : ''),
            ]),
          ),
        );
      }
      reader.panel.addEventListener('close', () => world.personal?.tokens?.reset(), { once: true });
      reader.show('用量手账', ...lines);
    },
    work() {
      const content: HTMLElement[] = [
        rows([
          ['工具调用', count(tools.total)],
          ['新记忆', count(creations.memories)],
          ['新角色卡', count(creations.characterCards)],
          ['新工作流', count(creations.workflows)],
        ]),
      ];
      if (tools.top.length > 0)
        content.push(
          sub('最常用的工具'),
          rows(tools.top.map((tool) => [tool.name, `${count(tool.count)} 次 · ${percentText(tool.count, tools.total)}`])),
        );
      if (aiWork.durationMs > 0)
        content.push(note(`AI 等待与输出耗时共 ${count(aiWork.durationMs / 1000)} 秒，包含重新生成的版本。`));
      if (aiWork.coverageStart !== null)
        content.push(note(`耗时记录始于 ${monthDay(localDate(aiWork.coverageStart))}。`));
      if (aiWork.longestReplyTokens > 0)
        content.push(note(`最长的一次回复写下 ${count(aiWork.longestReplyTokens)} 个 Token。`));
      reader.show('这一年的协作', ...content);
    },
    sameDay() {
      const sections: HTMLElement[] = [];
      if (meeting.length)
        sections.push(
          sub('你发消息的那天，Operit 发布了正式版'),
          rows(meeting.map((d) => [monthDay(d.date), `${d.tags.join('、')} · ${count(d.messages)} 条消息`])),
          note('发布时间按本机时区换算。同日发布多个版本计作一天。'),
        );
      if (user.github !== null) {
        const login = user.github.login;
        const me = stars.identity(login);
        sections.push(sub(`@${login}`));
        if (me !== null) {
          sections.push(note(`${stampDate(me.date)}，你点亮了快照中的第 ${count(me.rank)} 颗星。`));
          if (me.peers > 0) sections.push(note(`同一天，还有 ${count(me.peers)} 人点亮了星星。`));
        } else sections.push(note(`截至 ${monthDay(lastDate(p.window))}，项目星标快照中没有你的名字。`));
        if (p.contributors.logins.some((name) => name.toLowerCase() === login.toLowerCase()))
          sections.push(note(`今年的 ${p.contributors.total} 位贡献者里也有你。`));
        sections.push(localMarket);
      }
      reader.show('我们的交汇', ...sections);
    },
  };
}
