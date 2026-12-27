import { lastDate, monthDay } from '../data/dates.ts';
import { localDate, localTime, pad2, percentText } from '../data/format.ts';
import { loadPersonalMarket } from '../data/load.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import type { World } from '../world/world.ts';
import { ledger } from './ledger.ts';
import { clockChart, almanac } from './charts.ts';
import { count, stampDate, type Observations } from './numbers.ts';
import {
  button,
  link,
  chapter,
  note,
  quote,
  rank,
  rows,
  smallPrint,
  stats,
  sub,
  segments,
  type Reader,
} from './reading.ts';

export function creations(user: UserReport) {
  const { characterCards, workflows } = user.creations;
  const total = characterCards + workflows;
  const values = chapter(
    sub('亲手创造', `合计 ${count(total)} 件`),
    stats(['新角色卡', count(characterCards)], ['新工作流', count(workflows)]),
  );
  if (total > 0) {
    const distribution = el('div', 'split');
    const parts = [characterCards, workflows].map((n) => {
      const item = el('i');
      item.style.flexGrow = String(n);
      return item;
    });
    distribution.append(...parts);
    values.append(
      distribution,
      smallPrint(
        `角色卡占 ${percentText(characterCards, total)}，工作流占 ${percentText(workflows, total)}。按今年创建的记录统计。`,
        'layers',
      ),
    );
  }
  return values;
}

export function personalArchive(reader: Reader, p: ProjectReport, user: UserReport, stars: Observations, world: World) {
  const { conversation, messages, tokens, tools, aiWork } = user;
  const personal = world.personal;
  if (personal === null) throw new Error('个人篇尚未装入');
  const dial = personal.meeting;
  const meeting = dial.entries;
  const localMarket = el('div', 'personal-market');
  const ask = async () => {
    localMarket.replaceChildren(note('正在读取公开作品…'));
    try {
      const m = await loadPersonalMarket();
      const titles = el(
        'ul',
        'works',
        m.titles.map((s) => el('li', '', [s])),
      );
      localMarket.replaceChildren(
        stats(['发布作品', count(m.entries)], ['累计下载', count(m.downloads)], ['收到喜欢', count(m.likes)]),
        titles,
      );
    } catch (error) {
      console.error('[annual-report] 市场请求失败', error);
      localMarket.replaceChildren(
        note(error instanceof Error ? error.message : String(error)),
        button('重新查询', () => void ask()),
      );
    }
  };
  localMarket.append(link('联网查询我的公开作品', () => void ask()));
  function letter() {
    const m = user.firstMessage;
    if (m === null) return;
    const date = localDate(m.at),
      t = localTime(m.at);
    const page = el('section', 'first-letter', [
      el('div', 'salutation', [
        el('span', '', ['Operit']),
        el('time', '', [`${stampDate(date)}   ${pad2(t.hour)}:${pad2(t.minute)}`]),
      ]),
      el('blockquote', '', [m.text]),
      el('footer', '', [el('small', '', [m.chatTitle]), el('strong', '', ['初见'])]),
    ]);
    reader.show(
      {
        motif: 'letter',
        title: '第一封信',
        value: `${pad2(date.month)}.${pad2(date.day)}`,
        unit: '今年的第一句',
        series: [],
      },
      page,
      smallPrint('这段内容只在本机展示，不印在分享海报上。', 'lock'),
      link('翻到对话回声', words),
    );
  }
  function words() {
    const sections: HTMLElement[] = [];
    if (conversation !== null) {
      const m = conversation;
      const phrases = el('ol', 'phrases');
      for (const phrase of m.phrases) {
        const term = el('li', 'phrase', [
          el('strong', '', [`「${phrase.text}」`]),
          el('span', '', [`${count(phrase.count)} 次`]),
        ]);
        const size = (100 * phrase.count) / Math.max(1, ...m.phrases.map((p) => p.count));
        term.style.setProperty('--fraction', size + '%');
        phrases.append(term);
      }
      sections.push(
        stats(
          ['文字消息', count(m.textMessages)],
          ['平均字数', m.textMessages > 0 ? count(m.characters / m.textMessages) : '—'],
          ['最长一条', count(m.longest)],
        ),
      );
      if (m.phrases.length) sections.push(chapter(sub('常说的几句话', '重复次数'), phrases));
      sections.push(
        chapter(
          sub('提问的痕迹', `占文字消息 ${percentText(m.questions, m.textMessages)}`),
          note(`你发出的 ${count(m.textMessages)} 条文字消息里，有 ${count(m.questions)} 条带着问号。`),
        ),
      );
    }
    const total = messages.user + messages.ai;
    const split = el('div', 'split');
    const left = el('i'),
      right = el('i');
    left.style.flexGrow = String(messages.user);
    right.style.flexGrow = String(messages.ai);
    split.append(left, right);
    sections.push(
      chapter(
        sub('对话往来', `共 ${count(total)} 条消息`),
        split,
        stats(['你发出的', count(messages.user)], ['AI 回复', count(messages.ai)]),
        rows([
          ['新对话', count(messages.chatsCreated)],
          ['重新生成', count(messages.regenerations)],
          ['收藏', count(messages.favorites)],
        ]),
      ),
    );
    if (user.longestChat)
      sections.push(quote(user.longestChat.title, `消息最多的对话 · ${count(user.longestChat.messages)} 条消息`));
    if (user.topCharacter)
      sections.push(
        quote(
          user.topCharacter.name,
          `常聊角色 · ${count(user.topCharacter.chats)} 段对话 · ${count(user.topCharacter.messages)} 条消息`,
        ),
      );
    if (conversation !== null)
      sections.push(smallPrint('文字分析在本机完成，剔除了附件、引用和可识别的分支继承消息。', 'lock'));
    if (user.firstMessage !== null) sections.push(link('再读第一封信', letter));
    reader.show(
      {
        motif: 'echo',
        title: '对话回声',
        value: count(conversation === null ? messages.user : conversation.characters),
        unit: conversation === null ? '条发出消息' : '个字符',
        series: [messages.user, messages.ai],
      },
      ...sections,
    );
  }
  function models() {
    const data = tokens.topModels;
    const byVolume = data.some((m) => m.tokens > 0);
    const sections: HTMLElement[] = [];
    const list = el('div', 'model-list');
    const totalByModel = data.reduce((n, m) => n + m.tokens, 0);
    const countByModel = data.reduce((n, m) => n + m.requests, 0);
    function compare(calls: boolean) {
      const unit = calls ? '次调用' : 'Token';
      const total = calls ? tokens.requests : tokens.total;
      const active = total - (calls ? countByModel : totalByModel);
      const values = data.map((m) => ({
        title: m.model,
        value: calls ? m.requests : m.tokens,
        display: percentText(calls ? m.requests : m.tokens, total),
        label: calls
          ? `${count(m.requests)} 次调用`
          : m.tokens
            ? `${count(m.tokens)} Token · ${count(m.requests)} 次调用`
            : '用量未记录',
      }));
      list.replaceChildren(
        rank(
          values.sort((a, b) => b.value - a.value),
          total,
        ),
      );
      if (active > 0) list.append(rows([['其他模型', `${count(active)} ${unit}`]]));
    }
    compare(!byVolume);
    const models = chapter(sub('模型占比', byVolume ? '按已知用量入选' : '按调用次数'));
    if (byVolume) models.append(segments(['按用量', '按调用'], (i) => compare(i === 1)));
    models.append(list);
    sections.push(models);
    if (byVolume && data.length > 1) {
      const lead = data[0];
      const fraction = lead.requests / tokens.requests;
      const part = lead.tokens / tokens.total;
      const comparison = part > fraction ? '每次调用平均用量高于整体。' : '每次调用平均用量低于整体。';
      if (!tokens.incomplete && Math.abs(part - fraction) > 0.01)
        sections.push(
          quote(
            lead.model,
            `占已知 Token 的 ${percentText(part, 1)}，占总调用的 ${percentText(fraction, 1)}。${comparison}`,
          ),
        );
    }
    if (tokens.incomplete)
      sections.push(
        smallPrint(
          byVolume
            ? '部分调用没有用量记录，Token 占比仅按已知用量计算。'
            : '没有可统计的 Token 记录，图中显示的是模型调用次数占比。',
        ),
      );
    sections.push(link('查看逐月用量', usage));
    reader.show(
      {
        motif: 'planets',
        title: '同行的模型',
        value: byVolume ? percentText(data[0].tokens, tokens.total) : count(tokens.requests),
        unit: byVolume ? '首位模型用量占比' : '次模型调用',
        series: data.map((m) => (byVolume ? m.tokens : m.requests)),
      },
      ...sections,
    );
  }
  function resetUsage() {
    world.personal?.tokens?.reset();
  }
  function usage() {
    const content: HTMLElement[] = [
      ledger(user, (index) => {
        if (index === null) world.personal?.tokens?.reset();
        else world.personal?.tokens?.select(index);
      }),
    ];
    if (tokens.topModels.length) content.push(link('查看各模型用量', models));
    reader.panel.addEventListener('close', resetUsage, { once: true });
    const measured = tokens.total > 0,
      split = tokens.cacheRate !== null && !tokens.incomplete;
    const series = measured
      ? split
        ? [tokens.input - tokens.cachedInput, tokens.cachedInput, tokens.output]
        : [tokens.input, 0, tokens.output]
      : [tokens.requests];
    const active = tokens.monthDetails.filter((m) => m.requests > 0).length;
    reader.show({ motif: 'stream', title: '用量手账', value: count(active), unit: '个月有模型调用', series }, ...content);
  }
  function work() {
    const top = tools.top;
    const sections: HTMLElement[] = [];
    if (top.length) {
      const rest = tools.total - top.reduce((n, t) => n + t.count, 0);
      const bar = el('div', 'tool-stack');
      const history = top.map((t) => t.count);
      if (rest > 0) history.push(rest);
      for (const n of history) {
        const part = el('i');
        part.style.flexGrow = String(n);
        bar.append(part);
      }
      const list = rank(
        top.map((t) => ({
          title: t.name,
          label: `${count(t.count)} 次`,
          display: percentText(t.count, tools.total),
          value: t.count,
        })),
        tools.total,
      );
      sections.push(chapter(sub('常用工具', '占全部调用的比例'), bar, list));
      if (rest > 0) sections.push(rows([['其余工具合计', `${count(rest)} 次`]]));
    }
    if (aiWork.durationMs > 0) sections.push(link('AI 时间记录', hourglass));
    reader.show(
      { motif: 'tools', title: '工具协作', value: count(tools.total), unit: '次调用', series: top.map((t) => t.count) },
      ...sections,
    );
  }
  function hourglass() {
    const seconds = aiWork.durationMs / 1000;
    const hours = Math.floor(seconds / 3600),
      minutes = Math.floor(seconds / 60) % 60;
    const portions = [
      ['小时', hours],
      ['分钟', minutes],
      ['秒', Math.floor(seconds) % 60],
    ] as const;
    const time = el(
      'div',
      'timepieces',
      portions.map(([unit, n]) => el('div', '', [el('strong', '', [pad2(n)]), el('span', '', [unit])])),
    );
    const content = [
      chapter(
        sub('等待与输出的总时长'),
        time,
        smallPrint('耗时按每次等待和输出累计，包含重新生成的版本。显示到整秒。', 'clock'),
      ),
    ];
    const records: [string, string][] = [];
    if (aiWork.coverageStart !== null) records.push(['开始记录', stampDate(localDate(aiWork.coverageStart))]);
    if (aiWork.longestReplyTokens > 0) records.push(['最长单次回复', `${count(aiWork.longestReplyTokens)} Token`]);
    if (records.length) content.push(chapter(sub('记录范围'), rows(records)));
    if (tools.total) content.push(link('查看工具协作', work));
    reader.show(
      {
        motif: 'sand',
        title: '沙漏里的时间',
        value: seconds < 60 ? '不到 1' : count(hours > 0 ? hours : minutes),
        unit: hours > 0 ? '小时' : '分钟',
        series: [],
      },
      ...content,
    );
  }
  function sameDay() {
    const sections: HTMLElement[] = [];
    if (meeting.length) {
      const list = el('ol', 'chronicle');
      for (const [i, d] of meeting.entries()) {
        const readDay = button(
          '',
          () => {
            dial.index = i;
            reader.panel.close();
          },
          'read-day',
        );
        readDay.append(
          el('time', '', [monthDay(d.date)]),
          el('strong', '', [d.tags.join('、')]),
          el('small', '', [`${count(d.messages)} 条消息`]),
        );
        if (i === dial.index) readDay.setAttribute('aria-current', 'date');
        list.append(el('li', 'release-entry', [readDay]));
      }
      sections.push(
        chapter(
          sub('对话与发布同日', '点日期回到年轮'),
          list,
          smallPrint('按设备时区换算正式版发布时间，同一日的多个版本合并计算。', 'calendar'),
        ),
      );
    }
    if (user.github !== null) {
      const login = user.github.login;
      const me = stars.identity(login);
      const membership = chapter(sub('你的 GitHub 星标'), el('strong', 'handle', ['@' + login]));
      if (me !== null) {
        membership.append(note(`${stampDate(me.date)}，你点亮了快照中的第 ${count(me.rank)} 颗星。`));
        if (me.peers > 0) membership.append(note(`同一天，还有 ${count(me.peers)} 人点亮了星星。`));
      } else membership.append(note(`截至 ${monthDay(lastDate(p.window))}，快照中没有你的星标。`));
      if (p.contributors.logins.some((name) => name.toLowerCase() === login.toLowerCase()))
        membership.append(note(`今年的 ${p.contributors.total} 位贡献者中也有你。`));
      sections.push(membership, chapter(sub('我发布的作品'), localMarket));
    }
    reader.show(
      {
        motif: 'meeting',
        title: '我们的交汇',
        value: count(meeting.length),
        unit: '个交汇日',
        series: meeting.map((m) => m.messages),
      },
      ...sections,
    );
    const active = reader.panel.querySelector<HTMLElement>('[aria-current="date"]');
    if (active !== null) reader.reveal(active);
  }
  return {
    calendar() {
      const calendar = almanac(user, reader.top);
      reader.show(
        {
          motif: 'hills',
          title: '对话日历',
          value: count(user.activity.activeDays),
          unit: '天有对话',
          series: calendar.series,
        },
        ...calendar.sections,
      );
    },
    time() {
      const diary = personal.diaryWorld;
      if (diary === null) throw new Error('昼夜表盘尚未装入');
      const { sections, peak } = clockChart(user, diary.selected, (index) => diary.choose(index));
      reader.show(
        {
          motif: 'dial',
          title: '昼夜刻度',
          value: `${pad2(peak.hour)}:00`,
          unit: '最常开口的时段',
          series: user.hours.byHour,
        },
        ...sections,
      );
    },
    create() {
      reader.show(
        {
          motif: 'craft',
          title: '我的创作',
          value: count(user.creations.characterCards + user.creations.workflows),
          unit: '件创作',
          series: [user.creations.characterCards, user.creations.workflows],
        },
        creations(user),
      );
    },
    letter,
    words,
    tokens: usage,
    models,
    work,
    hourglass,
    sameDay,
  };
}
