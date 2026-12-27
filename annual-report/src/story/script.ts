import { bridge } from '../bridge.ts';
import { lastDate, monthDay, togetherDays } from '../data/dates.ts';
import { compactCount, daysBetween, durationParts, localDate, pad2 } from '../data/format.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import type { World } from '../world/world.ts';
import { personalArchive, projectArchive } from './archive.ts';
import { count, crossings, peakHour, stampDate, type Observations } from './numbers.ts';
import { button, note, rows, sub, type Reader } from './reading.ts';

type Site = 'north' | 'south' | 'east' | 'west' | 'center';

export interface Cue {
  at: number;
  id: string;
  name: string;
  site: Site;
  tag: string;
  headline: string;
  unit: string;
  copy: string;
  more?: [string, () => void];
}

export function projectScript(reader: Reader, p: ProjectReport, records: Observations): Cue[] {
  const details = projectArchive(reader, p, records);
  const entries = Object.values(p.market.newEntries).reduce((n, m) => n + m, 0);
  const month = p.commits.byMonth.indexOf(Math.max(...p.commits.byMonth));
  return [
    { at: 0, id: 'cover', name: '星河手记', site: 'center', tag: '', headline: '', unit: '', copy: '' },
    {
      at: 1,
      id: 'commits',
      name: '代码之城',
      site: 'north',
      tag: '代码之城',
      headline: count(p.commits.total),
      unit: '次提交',
      copy: `河岸上，每扇亮窗都是一次提交。${month + 1} 月最多，共 ${count(p.commits.byMonth[month])} 扇。`,
      more: ['看一周的灯火', details.commits],
    },
    {
      at: 2,
      id: 'releases',
      name: '穿过月门',
      site: 'east',
      tag: '版本之路',
      headline: `${p.releases.formal.length}`,
      unit: '个正式版',
      copy: `一版一座月门。沿途还有 ${count(p.releases.patchCount)} 次补丁更新。`,
      more: ['沿时间回看', details.releases],
    },
    {
      at: 3,
      id: 'contributors',
      name: '共同署名',
      site: 'south',
      tag: '共同署名',
      headline: `${p.contributors.total}`,
      unit: '位贡献者',
      copy:
        records.firstFans > 0
          ? `有 ${records.firstFans} 位新朋友，先点亮了一颗星，后来写下了第一笔提交。`
          : `${p.contributors.newcomers.length} 个新名字，加入了这一年的故事。`,
      more: ['读他们的名字', details.authors],
    },
    {
      at: 4,
      id: 'market',
      name: '沿岸集市',
      site: 'north',
      tag: '插件市场',
      headline: count(entries),
      unit: '件新作品',
      copy: `${count(p.market.newPublishers)} 位新发布者来到集市。所有公开作品已累计下载 ${compactCount(p.market.downloads)} 次。`,
      more: ['逛一逛集市', details.market],
    },
    {
      at: 5,
      id: 'stars',
      name: '万人星系',
      site: 'west',
      tag: 'GITHUB STARS',
      headline: count(p.stars.atEnd),
      unit: '颗星',
      copy: '每个光点，都对应一个留下星标的人。',
      more: ['星光档案', details.stars],
    },
    {
      at: 6,
      id: 'orbit',
      name: '星光未断',
      site: 'south',
      tag: `截至 ${monthDay(lastDate(p.window))} · 留存星标`,
      headline: records.streak > 0 ? count(records.streak) : '等一束光',
      unit: records.streak > 0 ? '天' : '',
      copy:
        records.streak === 0
          ? '这段时间，星标名单里还没有留下新名字。'
          : records.streak === records.history.length
            ? `从元旦到 ${monthDay(lastDate(p.window))}，每天都有人点亮一颗新星。`
            : `这是今年最长的一段连续星光。${monthDay(records.peak.date)} 一天就亮起了 ${records.peak.value} 颗。`,
      more: ['回看纪念时刻', details.stars],
    },
  ];
}

export function privateScript(
  reader: Reader,
  p: ProjectReport,
  records: Observations,
  user: UserReport,
  world: World,
): Cue[] {
  const details = personalArchive(reader, p, user, records, world);
  const { tokens, activity, conversation, firstMessage, tools, hours, creations, memoryMap, aiWork } = user;
  const install = localDate(user.install.firstInstallAt);
  const together = togetherDays(user);
  const first = firstMessage === null ? null : localDate(firstMessage.at);
  const moment = peakHour(hours.byHour);
  const streak = activity.longestStreak;
  const model = tokens.topModels.find((item) => item.tokens > 0);
  const time = durationParts(aiWork.durationMs);
  const dates = crossings(p, user);
  const active = user.messages.user > 0;
  const scenes: Cue[] = [
    {
      at: 7,
      id: 'meet',
      name: '你的那颗星',
      site: 'center',
      tag: '从这里起，是你的故事',
      headline: together > 0 ? count(together) : '初见',
      unit: together > 0 ? '天' : '',
      copy:
        together > 0
          ? `${stampDate(install)}，Operit 在这台设备上安了家。`
          : '这次安装在统计期结束后。我们的故事，刚刚开始。',
    },
  ];
  if (first !== null)
    scenes.push({
      at: 8,
      id: 'first-words',
      name: '纸上的第一句',
      site: 'west',
      tag: `${monthDay(first)}   /   第一封信`,
      headline: '还记得吗',
      unit: '',
      copy: '这一年，我们的对话从这里开始。',
      more: ['读这封信', details.words],
    });
  if (tokens.total > 0 || tokens.requests > 0) {
    const start = tokens.coverageStart === null ? '' : `从 ${monthDay(localDate(tokens.coverageStart))} 起，`;
    scenes.push({
      at: 9,
      id: 'tokens',
      name: '字句成河',
      site: 'south',
      tag: '字句成河',
      headline: tokens.total > 0 ? compactCount(tokens.total) : count(tokens.requests),
      unit: tokens.total > 0 ? (tokens.incomplete ? '已知 Token' : 'Token') : '次调用',
      copy:
        tokens.total > 0
          ? `${start}${count(tokens.requests)} 次模型调用。每一次输入与回应，都在河里留下颜色。`
          : '记录里有模型调用，但缺少可统计的 Token 用量。',
      more: ['逐月解析用量', details.tokens],
    });
    if (model)
      scenes.push({
        at: 10,
        id: 'models',
        name: '同行的模型',
        site: 'north',
        tag: '同行的模型',
        headline: model.model,
        unit: '',
        copy: `已知用量最多的模型，承载了 ${compactCount(model.tokens)} 个 Token。`,
        more: ['查看各模型用量', details.tokens],
      });
  }
  if (active) {
    scenes.push({
      at: 11,
      id: 'calendar',
      name: '时间山脉',
      site: 'north',
      tag: '时间山脉',
      headline: count(activity.activeDays),
      unit: '天有对话',
      copy:
        streak === null
          ? '有对话的日子亮起一盏灯，山势随五日加权平均消息量起伏。'
          : `每一点光，都是我们聊过的一天。最长连续聊了 ${streak.days} 天。`,
      more: ['翻看每一天', details.calendar],
    });
    scenes.push({
      at: 12,
      id: 'clock',
      name: '昼夜刻度',
      site: 'west',
      tag: `${moment.name}`,
      headline: `${pad2(moment.hour)}:00`,
      unit: '',
      copy: `你最常在这个小时开口，一共发来 ${count(hours.byHour[moment.hour])} 条消息。`,
      more: ['读一读昼夜', details.time],
    });
    const short = conversation !== null && conversation.phrases.length > 0 ? conversation.phrases[0] : null;
    scenes.push({
      at: 13,
      id: 'conversation',
      name: '对话回声',
      site: 'south',
      tag: '本地对话分析',
      headline: conversation === null ? count(user.messages.user) : count(conversation.characters),
      unit: conversation === null ? '条消息' : '个字符',
      copy:
        short === null
          ? `今年，你发来了 ${count(user.messages.user)} 条消息。`
          : `有一句「${short.text}」，你说过 ${count(short.count)} 次。`,
      more: ['查看对话和短句', details.words],
    });
  }
  if (tools.total > 0) {
    const most = tools.top[0];
    scenes.push({
      at: 14,
      id: 'tools',
      name: '幕后齿轮',
      site: 'north',
      tag: '幕后齿轮',
      headline: count(tools.total),
      unit: '次工具调用',
      copy:
        most === undefined
          ? '你说的话，变成了一次次行动。'
          : `最大的齿轮是 ${most.name}，你调用了它 ${count(most.count)} 次。`,
      more: ['查看协作记录', details.work],
    });
  }
  if (aiWork.durationMs > 0)
    scenes.push({
      at: 15,
      id: 'ai-time',
      name: '沙漏里的时间',
      site: 'west',
      tag: '沙漏里的时间',
      headline: aiWork.durationMs < 60000 ? '不到 1' : time.hours > 0 ? count(time.hours) : String(time.minutes),
      unit: time.hours > 0 ? '小时' : '分钟',
      copy:
        (time.hours > 0 && time.minutes > 0 ? `还有 ${time.minutes} 分钟。` : '') +
        '这些沙粒记下了 AI 等待和输出的时间。',
      more: ['看时间的去向', details.work],
    });
  if (memoryMap.stars.length > 0 || creations.characterCards + creations.workflows > 0)
    scenes.push({
      at: 16,
      id: 'memory-sky',
      name: '记忆生长',
      site: 'west',
      tag: '记忆生长',
      headline: memoryMap.stars.length
        ? count(creations.memories)
        : count(creations.characterCards + creations.workflows),
      unit: memoryMap.stars.length ? '条新记忆' : '件新创作',
      copy: memoryMap.stars.length
        ? `其中 ${count(memoryMap.totalLinks)} 对此刻相连。横向转动树冠，点星星找回它们。`
        : `你创建了 ${creations.characterCards} 张角色卡和 ${creations.workflows} 条工作流。`,
      more: ['记忆与创作', details.work],
    });
  if (dates.length > 0 || user.github !== null) {
    const who = user.github === null ? null : records.identity(user.github.login);
    scenes.push({
      at: 17,
      id: 'crossings',
      name: '同一天',
      site: 'south',
      tag: '我们的交汇',
      headline: dates.length ? String(dates.length) : '相遇',
      unit: dates.length ? '个交汇日' : '',
      copy: dates.length
        ? `你发出消息的同一天，Operit 也发布了正式版。最早的一次是 ${monthDay(dates[0].date)}。`
        : who === null
          ? '在远方，我们还有一条航线。'
          : `你是这片星空里的第 ${count(who.rank)} 颗星。`,
      more: ['沿着年轮找你', details.sameDay],
    });
  }
  if (!active && !tokens.requests && !tokens.total)
    scenes.push({
      at: 10,
      id: 'quiet',
      name: '留白',
      site: 'center',
      tag: '留给明年的信',
      headline: '还有一片留白',
      unit: '',
      copy: '这一年，没留下对话和用量记录。下一次见面，从第一句话开始。',
    });
  scenes.push({ at: 18, id: 'poster', name: '留在纸上', site: 'center', tag: '', headline: '', unit: '', copy: '' });
  return scenes.sort((a, b) => a.at - b.at);
}

export function memoryNavigator(reader: Reader, world: World, user: UserReport, refresh: () => void) {
  const { stars, edges } = user.memoryMap;
  const field = el('div', 'memory-nav');
  field.dataset.control = '';
  const info = button('', () => read(), 'memory-body');
  const order = stars.map((_, i) => i).sort((a, b) => stars[a].date.localeCompare(stars[b].date));
  const dates = stars.map((s) => localDate(s.date));
  let current = 0;
  const personal = world.personal;
  if (personal === null || personal.tree === null) throw new Error('记忆树尚未装入');
  const tree = personal.tree;
  let gap = 0,
    left = 0,
    right = 0;
  for (const { from, to } of edges) {
    const days = Math.abs(daysBetween(dates[from], dates[to]));
    if (days > gap) {
      gap = days;
      left = from;
      right = to;
    }
  }
  function select(i: number, animate = true) {
    current = i;
    const item = stars[i];
    if (animate) bridge.haptic('tick');
    tree.select(i, !animate);
    info.replaceChildren(
      el('strong', '', [item.title]),
      el('span', '', [`${monthDay(dates[i])} · ${item.neighbors} 条关联   ↗`]),
    );
    refresh();
  }
  function read() {
    const star = stars[current];
    const list = el('div', 'neighbors');
    const go = (i: number) => {
      reader.panel.close();
      select(i);
    };
    for (const i of tree.neighbors[current]) list.append(button(stars[i].title, () => go(i)));
    const sections: HTMLElement[] = [
      note(star.title),
      rows([
        ['创建日期', stampDate(dates[current])],
        ['关联的年度记忆', count(star.neighbors)],
      ]),
    ];
    if (list.childElementCount) sections.push(sub('沿图上的连线寻找'), list);
    if (gap > 0) sections.push(button(`看相隔 ${gap} 天写下的一对记忆`, () => go(current === left ? right : left)));
    if (user.creations.memories > stars.length)
      sections.push(note(`图中展示关联最多的 ${stars.length} 条记忆，关联数按全图统计。`));
    reader.show('记忆摘录', ...sections);
  }
  function step(offset: number) {
    select(order[(order.indexOf(current) + stars.length + offset) % stars.length]);
  }
  function arrow(direction: number) {
    const prev = direction < 0;
    const arrowButton = button(prev ? '‹' : '›', () => step(direction), prev ? 'prev' : 'next');
    arrowButton.setAttribute('aria-label', prev ? '按时间查看上一条记忆' : '按时间查看下一条记忆');
    return arrowButton;
  }
  if (stars.length > 1) field.append(arrow(-1));
  field.append(info);
  if (stars.length > 1) field.append(arrow(1));
  select(0, false);
  return {
    field,
    select,
    get current() {
      return current;
    },
  };
}
