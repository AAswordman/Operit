import { bridge } from '../bridge.ts';
import { lastDate, monthDay, togetherDays } from '../data/dates.ts';
import { compactCount, daysBetween, durationParts, localDate, pad2 } from '../data/format.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import type { World } from '../world/world.ts';
import { personalArchive, creations } from './archive.ts';
import { projectArchive } from './project.ts';
import { count, peakHour, stampDate, type Observations } from './numbers.ts';
import { clamp } from '../world/path.ts';
import { button, icon, segments, smallPrint, stats, sub, chapter, note, type Reader } from './reading.ts';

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
    { at: 0, id: 'cover', name: '年度总结报告', site: 'center', tag: '', headline: '', unit: '', copy: '' },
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
      copy: `纸船穿过一道道月门。两次正式发布之间，还有 ${count(p.releases.patchCount)} 次补丁更新。`,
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
      copy: '船离开河岸。那些遥远的光点，原来都是为 Operit 点过星的人。',
      more: ['星光档案', details.stars],
    },
    {
      at: 6,
      id: 'orbit',
      name: '星光接力',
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
      more: ['回看纪念时刻', details.milestones],
    },
  ];
}

export function privateScript(
  reader: Reader,
  p: ProjectReport,
  records: Observations,
  user: UserReport,
  world: World,
  memory: ReturnType<typeof memoryNavigator> | null,
): Cue[] {
  const details = personalArchive(reader, p, user, records, world);
  const { tokens, activity, conversation, firstMessage, tools, hours, creations, memoryMap, aiWork } = user;
  const install = localDate(user.install.firstInstallAt);
  const together = togetherDays(user);
  const first = firstMessage === null ? null : localDate(firstMessage.at);
  const moment = peakHour(hours.byHour);
  const streak = activity.longestStreak;
  const model = tokens.topModels.find((item) => item.tokens > 0);
  const time = durationParts(Math.floor(aiWork.durationMs / 60000) * 60000);
  const personal = world.personal;
  if (personal === null) throw new Error('个人篇尚未装入');
  const dates = personal.meeting.entries;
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
      copy: '拆开纸船，这一年的第一句话还在。',
      more: ['读这封信', details.letter],
    });
  if (tokens.total > 0 || tokens.requests > 0) {
    const start = tokens.coverageStart === null ? '' : `从 ${monthDay(localDate(tokens.coverageStart))} 起，`;
    scenes.push({
      at: 9,
      id: 'tokens',
      name: tokens.total > 0 ? '字句成河' : '调用月历',
      site: 'south',
      tag: tokens.total > 0 ? '字句成河' : '调用月历',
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
        more: ['查看各模型用量', details.models],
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
        '当你把事交给 AI，沙漏记下它等待和输出的时间。',
      more: ['看时间的去向', details.hourglass],
    });
  if (memoryMap.stars.length > 0 || creations.characterCards + creations.workflows > 0)
    scenes.push({
      at: 16,
      id: 'memory-sky',
      name: memoryMap.stars.length ? '记忆星图' : '我的创作',
      site: 'west',
      tag: memoryMap.stars.length ? '记忆星图' : '创作手记',
      headline: memoryMap.stars.length
        ? count(creations.memories)
        : count(creations.characterCards + creations.workflows),
      unit: memoryMap.stars.length ? '条新记忆' : '件新创作',
      copy: memoryMap.stars.length
        ? memoryMap.totalLinks > 0
          ? `${count(memoryMap.totalLinks)} 对记忆相连 · 横滑转动树冠`
          : memoryMap.stars.length === 1
            ? '一朵花，记下了这一天'
            : '一颗星，记下一个日子'
        : `你创建了 ${creations.characterCards} 张角色卡和 ${creations.workflows} 条工作流。`,
      more: [memory === null ? '查看创作' : '翻开记忆簿', memory === null ? details.create : memory.book],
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
        ? '你发出消息的当天，Operit 也发布了正式版。点金线，两条时间线就在那天相遇。'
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
  const dates = stars.map((s) => localDate(s.date));
  let current = 0;
  const personal = world.personal;
  if (personal === null || personal.tree === null) throw new Error('记忆树尚未装入');
  const tree = personal.tree;
  const order = tree.order;
  const pins = el('div', 'memory-pins');
  const titles = stars.map((star) => el('span', '', [star.title]));
  const stamps = dates.map((date) => `${pad2(date.month)}.${pad2(date.day)}`);
  const tags = stars.map((star) => star.title.match(/^([^：:\n]{1,5})[：:]/u));
  const repeats = stamps.map((key) => stamps.indexOf(key) !== stamps.lastIndexOf(key));
  const labels = stars.map((star, i) => {
    const tag = button(
      '',
      () => {
        if (i === current) read();
        else select(i);
      },
      'memory-pin',
    );
    tag.setAttribute('aria-label', `${monthDay(dates[i])} · ${star.title}`);
    const stamp = repeats[i] ? `${stamps[i]} · ${pad2(order.indexOf(i) + 1)}` : stamps[i];
    tag.append(el('small', '', [stamp]), titles[i]);
    pins.append(tag);
    return tag;
  });
  let displayOrder: number[] = [];
  // 实测标题宽度。长标题在下方阅读，枝头标注日期与已有的短分类，同日用序号区分。
  const metrics = document.createElement('canvas').getContext('2d');
  if (metrics === null) throw new Error('无法测量星图文字');
  metrics.font = '560 12.5px ' + getComputedStyle(document.documentElement).getPropertyValue('--font');
  const widths = stars.map((s) => Math.ceil(metrics.measureText(s.title).width) + 6);
  let lastChip = 0;
  let bottom = 0,
    viewportHeight = 0;
  const size = new ResizeObserver(() => {
    if (!field.hidden) {
      bottom = field.offsetTop;
      refresh();
    }
  });
  size.observe(field);
  function place(w: number, h: number, alpha: number) {
    if (alpha < 0.12) {
      if (!pins.hidden) pins.hidden = true;
      return;
    }
    pins.hidden = false;
    pins.style.opacity = String(alpha);
    pins.inert = alpha < 0.65;
    const narrow = w / h < 1.18;
    const compact = h < 680;
    const chip = narrow ? Math.min(w * 0.274, 110) : 122;
    if (lastChip !== chip) {
      lastChip = chip;
      titles.forEach((part, i) => {
        const tag = tags[i];
        if (widths[i] <= chip) part.textContent = stars[i].title;
        if (widths[i] > chip && tag !== null) part.textContent = tag[1];
      });
    }
    const rects: { x: number; y: number; half: number; width: number }[] = [];
    const locations = displayOrder.map((i) => {
      const v = tree.point(i);
      return { i, x: (1 + v.x) * 0.5 * w, y: (1 - v.y) * 0.5 * h };
    });
    const cap = narrow ? Math.min(h * 0.338, 240) : 54;
    if (viewportHeight !== h) {
      viewportHeight = h;
      bottom = field.offsetTop;
    }
    const limit = bottom - 10;
    for (const { i, x, y } of locations) {
      const pin = labels[i];
      if (x < 10 || x > w - 10 || y < cap || y > limit || (!narrow && x < w * 0.348)) {
        pin.hidden = true;
        continue;
      }
      const showTitle = !compact && (widths[i] <= chip || tags[i] !== null);
      const minimum = repeats[i] ? 76 : 54;
      const width = showTitle ? Math.max(minimum, Math.min(chip, widths[i])) : minimum;
      const x0 = clamp(x, width / 2 + 12, w - width / 2 - 16);
      const pad = stars.length === 1 ? h * 0.124 : i === current ? 21 : 16;
      const half = showTitle ? 18 : 10;
      const down = stars.length > 1 && stars.length <= 10 && y > h * 0.52;
      const options = down ? [y + pad + half, y - pad - half] : [y - pad - half, y + pad + half];
      let show = false;
      for (const cy of options) {
        if (cy - half < cap || cy + half > limit) continue;
        if (rects.some((r) => Math.abs(r.x - x0) < (width + r.width) * 0.5 + 9 && Math.abs(r.y - cy) < half + r.half + 8))
          continue;
        if (locations.some((p) => p.i !== i && Math.abs(p.x - x0) < width * 0.5 + 12 && Math.abs(p.y - cy) < half + 13))
          continue;
        titles[i].hidden = !showTitle;
        pin.style.transform = `translate3d(${x0}px,${cy}px,0) translate(-50%,-50%)`;
        show = true;
        rects.push({ x: x0, y: cy, half, width });
        break;
      }
      if (pin.hidden === show) pin.hidden = !show;
    }
  }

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
    const circle = Array.from(tree.neighbors[i]);
    displayOrder = [i, ...circle.slice(0, stars.length <= 10 ? 9 : 4)];
    if (stars.length <= 10 && !circle.length) displayOrder.push(...order.filter((k) => !displayOrder.includes(k)));
    labels.forEach((label, k) => {
      label.hidden = true;
      label.setAttribute('aria-pressed', String(k === i));
      label.classList.toggle('linked', tree.neighbors[i].has(k));
    });
    info.replaceChildren(
      el('small', '', [
        stars.length === 1 ? stampDate(dates[i]) : `${monthDay(dates[i])}   ·   ${item.neighbors} 条关联`,
      ]),
      el('strong', '', [item.title]),
      el('span', '', [
        stars.length === 1 ? '查看记忆  ↗' : `${pad2(order.indexOf(i) + 1)} / ${pad2(stars.length)}    查看记忆  ↗`,
      ]),
    );
    refresh();
  }
  const cutoff = user.creations.memories > stars.length;
  const links = user.memoryMap.totalLinks;
  function focus(i: number) {
    select(i);
    reader.panel.close();
  }
  function indexItem(i: number, go: () => void, tail: string) {
    const item = button('', go, 'memory-entry');
    const when = el('time', '', [el('strong', '', [pad2(dates[i].day)]), el('small', '', [`${dates[i].month} 月`])]);
    item.append(when, el('span', '', [el('strong', '', [stars[i].title]), el('small', '', [tail])]), icon('next'));
    return item;
  }
  function read(i = current) {
    const star = stars[i];
    const circle = order.filter((k) => tree.neighbors[i].has(k));
    const locate = button('', () => focus(i), 'locate-memory');
    locate.append(icon('star'), '在星图中定位', icon('arrow'));
    const entry = el('div', 'memory-quote', [
      el('time', '', [stampDate(dates[i]) + '  ·  创建']),
      el('blockquote', '', [star.title]),
      locate,
    ]);
    const contents: HTMLElement[] = [entry];
    if (circle.length) {
      const others = el('div', 'memory-list');
      for (const k of circle) {
        const delta = daysBetween(dates[i], dates[k]);
        const text = delta === 0 ? '同日记下' : `${Math.abs(delta)} 天${delta > 0 ? '后' : '前'}记下`;
        others.append(indexItem(k, () => focus(k), text + ' · 定位星点'));
      }
      contents.push(chapter(sub('与它相连的记忆', `图中 ${circle.length} 条`), others));
    } else if (star.neighbors === 0) {
      contents.push(note('这条记忆暂时没有与其他年度记忆相连。'));
    }
    if (star.neighbors > circle.length)
      contents.push(note(`另有 ${star.neighbors - circle.length} 条关联记忆未收入这张星图。`));
    contents.push(smallPrint('金线代表当前的关联。相隔天数按两条记忆的创建日期计算。', 'book'));
    reader.show(
      { motif: 'link', title: '记忆摘录', value: count(star.neighbors), unit: '条关联', series: circle },
      ...contents,
    );
  }
  function book() {
    const listing = el('div', 'memory-list');
    const names = el('input', 'people-search');
    names.type = 'search';
    names.placeholder = '查找记忆标题';
    names.setAttribute('aria-label', '查找记忆标题');
    let byLinks = false;
    const counter = el('p', 'name-count');
    const byDegree = order.slice().sort((a, b) => stars[b].neighbors - stars[a].neighbors);
    function refresh() {
      listing.replaceChildren();
      const query = names.value.trim().toLowerCase();
      const selected = byLinks ? byDegree : order;
      for (const i of selected) {
        if (!stars[i].title.toLowerCase().includes(query)) continue;
        const tail = stars[i].neighbors ? `${stars[i].neighbors} 条关联` : '独立记忆';
        const item = indexItem(i, () => read(i), i === current ? '当前星点 · ' + tail : tail);
        if (i === current) item.setAttribute('aria-current', 'true');
        listing.append(item);
      }
      counter.textContent = listing.childElementCount ? `${listing.childElementCount} 条记忆` : '没有匹配的记忆';
    }
    names.addEventListener('input', refresh);
    const tabs = segments(['按日期', '按关联数'], (i) => {
      byLinks = i === 1;
      refresh();
    });
    refresh();
    const info = stats(
      ['当前关联', `${count(links)} 对`],
      [cutoff ? '图中独立' : '独立记忆', `${stars.filter((s) => !s.neighbors).length} 条`],
    );
    const controls = el('div', 'index-controls', [tabs, counter]);
    const entries = chapter(controls, names, listing);
    const content: HTMLElement[] = [info];
    if (gap > 0) {
      const span = el('details', 'memory-distance');
      const summary = el('summary', '', [
        icon('clock'),
        el('span', '', [cutoff ? '图中相隔最久的一对' : '相隔最久的一对']),
        el('strong', '', [`${gap} 天`]),
        icon('next'),
      ]);
      const pair = el('div', 'memory-list');
      const indices = [left, right].sort((a, b) => stars[a].date.localeCompare(stars[b].date));
      for (const [n, i] of indices.entries())
        pair.append(indexItem(i, () => read(i), n ? '后写下的记忆' : '先写下的记忆'));
      span.append(summary, pair);
      content.push(span);
    }
    if (cutoff)
      content.push(smallPrint(`目录和星图只展示关联最多的 ${stars.length} 条。关联数按全部年度记忆统计。`, 'layers'));
    content.push(entries);
    if (user.creations.characterCards + user.creations.workflows > 0) content.push(creations(user));
    content.push(smallPrint('本机记忆标题仅供你在手记里查看，不会印在海报上。', 'lock'));
    reader.show(
      {
        motif: 'tree',
        title: '记忆簿',
        value: count(user.creations.memories),
        unit: '条新记忆',
        series: order.map((i) => stars[i].neighbors),
      },
      ...content,
    );
  }
  function step(offset: number) {
    select(order[(order.indexOf(current) + stars.length + offset) % stars.length]);
  }
  function arrow(direction: number) {
    const prev = direction < 0;
    const arrowButton = button('', () => step(direction), prev ? 'prev' : 'next');
    arrowButton.append(icon(prev ? 'back' : 'next'));
    arrowButton.setAttribute('aria-label', prev ? '按时间查看上一条记忆' : '按时间查看下一条记忆');
    return arrowButton;
  }
  if (stars.length > 1) field.append(arrow(-1));
  field.append(info);
  if (stars.length > 1) field.append(arrow(1));
  select(0, false);
  return {
    field,
    pins,
    place,
    read,
    book,
    select,
    get current() {
      return current;
    },
  };
}
