import { logbook } from './logbook.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { localDate, compactCount, groupDigits, pad2, durationParts, percentText } from '../data/format.ts';
import { monthDay, togetherDays, lastDate } from '../data/dates.ts';
import { peakHour, crossings, type Observations } from '../story/numbers.ts';
import { clamp, lerp } from '../world/path.ts';

export const duration = 166;

// 镜头跟随配乐的节拍。缓行处留给阅读，越过城门、表针、信封时加速。
const keys: [number, number][] = [
  [0, 0],
  [3.7, 0.035],
  [5.3, 0.32],
  [11, 0.55],
  [14, 0.8],
  [16.6, 1],
  [20, 1.2],
  [22.6, 1.92],
  [24.5, 2.13],
  [26.8, 2.87],
  [29.6, 3.17],
  [32, 3.87],
  [35, 4.16],
  [38.3, 4.38],
  [44, 4.64],
  [47, 4.9],
  [50.8, 5.12],
  [54, 5.94],
  [56, 6.09],
  [59, 6.34],
  [65, 6.64],
  [68, 6.92],
  [71, 7.09],
  [73.8, 7.87],
  [77.2, 8.16],
  [80, 8.9],
  [83.4, 9.18],
  [85.7, 9.93],
  [88.6, 10.13],
  [90.7, 10.9],
  [94.1, 11.2],
  [96.1, 11.97],
  [99, 12.13],
  [101.3, 12.88],
  [104.1, 13.16],
  [107, 13.91],
  [111.4, 14.13],
  [114.1, 14.93],
  [120, 15.18],
  [123, 15.59],
  [126.5, 15.93],
  [131.3, 16.15],
  [134, 16.67],
  [136, 16.97],
  [140, 17.12],
  [142.1, 17.36],
  [147.5, 17.51],
  [150, 17.62],
  [157.8, 17.8],
  [160.8, 17.99],
  [166, 18],
];

// 保持严格单调，使放映、手动回滚、拖动进度条始终指向同一镜位。
function map(value: number, axis: 0 | 1) {
  const i = keys.findIndex((point) => point[axis] >= value);
  if (i === 0) return keys[0][1 - axis];
  if (i < 0) return keys[keys.length - 1][1 - axis];
  const a = keys[i - 1],
    b = keys[i];
  return lerp(a[1 - axis], b[1 - axis], clamp((value - a[axis]) / (b[axis] - a[axis]), 0, 1));
}
export const cameraAt = (second: number) => map(second, 0);
export const timeAt = (position: number) => map(position, 1);

export const arrivals = [
  [3.6, 5.3, 11.7, 13.55],
  [36.4, 38.8, 43.9, 46.9],
  [56.8, 59.25, 64.9, 66.95],
  [141, 142.4, 147.25, 148.85],
  [148.1, 150.1, 157.5, 159.95],
] as const;

export function interlude(sec: number) {
  return arrivals.findIndex(([a, , , b]) => sec >= a && sec < b);
}

export const passages = [
  { id: 'post', name: '岁末邮局', second: 8, tag: '接信' },
  { id: 'hands', name: '从问答到行动', second: 42, tag: '飞越河城' },
  { id: 'open', name: '折痕里的字', second: 62, tag: '拆信' },
  { id: 'beyond', name: 'Operit2', second: 145, tag: '预览中' },
  { id: 'reply', name: '收件人，是你', second: 155, tag: '投递' },
].map((item) => ({ ...item, at: cameraAt(item.second) }));
export type Card = [start: number, end: number, kicker: string, line: string, detail: string];
export type Caption = [start: number, end: number, line: string];

export function screenplay(project: ProjectReport, report: UserReport, stars: Observations) {
  const { tokens, activity, firstMessage, messages, hours, tools, aiWork, memoryMap, creations } = report;
  const { commits, market, releases, contributors } = project;
  const entries = Object.values(market.newEntries).reduce((s, n) => s + n, 0);
  const same = crossings(project, report);
  const days = togetherDays(report);
  const peak = peakHour(hours.byHour);
  const cards: Card[] = [
    [5, 12.4, '序  /  岁末邮局', '查无收件人', '邮戳上只有 ' + report.year + '。'],
    [14.1, 20.9, '01  /  写下第一行', groupDigits(commits.total) + ' 次提交', '我沿着亮起的窗口，寻找寄信的人。'],
    [
      21.1,
      25.5,
      'OPERIT   /   ANDROID',
      releases.formal.length + ' 个正式版',
      releases.formal.length > 1
        ? `${releases.formal[0].tag}   至   ${releases.formal[releases.formal.length - 1].tag}`
        : '写进这一年的版本记录',
    ],
    [
      25.7,
      30.6,
      '共同署名',
      contributors.total + ' 位贡献者',
      `其中 ${contributors.newcomers.length} 位，今年第一次提交。`,
    ],
    [30.9, 36.6, '沿河集市', groupDigits(entries) + ' 件新作品', '脚本、工具包、Skill 和 MCP'],
    [38, 46, '02  /  一起动手', '从问答，到行动', '读文件、查网页、整理成一份文档。'],
    [
      47,
      52.3,
      'GITHUB   /   截至 ' + monthDay(lastDate(project.window)),
      groupDigits(project.stars.atEnd) + ' 颗星',
      '这些亮光，来自仍在名单上的每一个人。',
    ],
    [
      52.8,
      57.4,
      '星光接力',
      '连续 ' + stars.streak + ' 天',
      `${monthDay(stars.peak.date)}，一天亮起 ${stars.peak.value} 颗星。`,
    ],
    [58.6, 65.6, '03  /  翻到背面', '这是谁的字迹？', ''],
    [
      67,
      72,
      'OPERIT   /   初见',
      days > 0 ? `相伴 ${groupDigits(days)} 天` : '初次见面',
      days > 0
        ? localDate(report.install.firstInstallAt).year +
          ' 年 ' +
          monthDay(localDate(report.install.firstInstallAt)) +
          '，我们在这台设备相遇。'
        : '',
    ],
    [142, 147.9, '下一站   /   预览中', 'Operit2', '让手机上的对话与任务，能在电脑上接着做。'],
    [149.4, 158.6, '尾声  /  投递成功', '收件人，是你。', ''],
  ];
  const captions: Caption[] = [
    [4.67, 7.33, '河上漂来一封信。'],
    [7.38, 11.33, '没有名字，只写了年份。'],
    [14.93, 17.04, '我循着灯光，一路找来。'],
    [17.12, 21.18, '每扇窗后，都还有人在忙。'],
    [31.15, 37.56, '不知从哪天起，我们向 AI 要的，已经不止一个答案。'],
    [39, 41.34, '我们开始问，'],
    [41.45, 45.99, '「能和我一起做这件事吗？」'],
    [58.95, 61.62, '我差点漏掉了第一行。'],
    [61.74, 65.94, '它藏在纸的折痕里。'],
  ];
  // 画面和字幕只讲本机记录中出现过的内容，配乐始终连续播放。
  if (messages.user && hours.latestNight !== null) {
    captions.push([89.5, 92.08, '有时，只有一个字。'], [92.16, 96.17, '有时，我们一直聊到天亮。']);
  }
  if (memoryMap.stars.length) captions.push([124.8, 130.8, '在树下，我把信举向光。']);
  if (messages.user || tools.total || creations.memories) {
    captions.push([135.48, 137.79, '原来，你在这里。'], [137.9, 141.3, '在每一件我们一起做过的小事里。']);
  }
  captions.push([150.4, 153.48, '这封信，写给现在的你。'], [153.58, 158.33, '寄信人，是一年前的你。']);
  if (firstMessage !== null)
    cards.push([73.15, 78.2, '本机记录   /   ' + monthDay(localDate(firstMessage.at)), '今年的第一句', '']);
  if (tokens.requests || tokens.total)
    cards.push([
      78.7,
      84,
      '字句成河',
      tokens.total > 0
        ? compactCount(tokens.total) + (tokens.incomplete ? ' 已知 Token' : ' Token')
        : groupDigits(tokens.requests) + ' 次调用',
      tokens.total > 0 ? `${groupDigits(tokens.requests)} 次模型调用` : '未记录 Token 用量',
    ]);
  if (tokens.topModels.some((m) => m.tokens > 0)) {
    const top = tokens.topModels[0];
    cards.push([84.5, 89, '同行的模型', top.model, '占已知用量的 ' + percentText(top.tokens, tokens.total)]);
  }
  if (messages.user) {
    cards.push(
      [
        89.7,
        95.2,
        '时间山脉',
        activity.activeDays + ' 天有对话',
        activity.longestStreak === null ? '' : `最长连续 ${activity.longestStreak.days} 天`,
      ],
      [
        95.7,
        100.1,
        '你最常开口的时刻',
        pad2(peak.hour) + ':00',
        groupDigits(hours.byHour[peak.hour]) + ' 条消息落在这个小时。',
      ],
      [100.4, 105, '对话回声', groupDigits(messages.user) + ' 条消息', '这一年的问题，一句句有了下文。'],
    );
  }
  if (tools.total)
    cards.push([
      105.8,
      112.3,
      '04  /  一句请求之后',
      groupDigits(tools.total) + ' 次工具调用',
      tools.top.length ? `${tools.top[0].name}   ·   ${groupDigits(tools.top[0].count)} 次` : '',
    ]);
  if (aiWork.durationMs > 0) {
    const { hours: h, minutes: m } = durationParts(aiWork.durationMs);
    cards.push([
      112.85,
      121.8,
      '等待与输出',
      aiWork.durationMs < 60000 ? '不到一分钟' : `${h ? h + ' 小时 ' : ''}${m} 分钟`,
      'AI 等待和输出的时候，沙子一粒一粒落下。',
    ]);
  }
  if (memoryMap.stars.length)
    cards.push([
      123,
      132.8,
      '记忆生长',
      groupDigits(creations.memories) + ' 条新记忆',
      memoryMap.totalLinks ? `${groupDigits(memoryMap.totalLinks)} 对记忆，此刻彼此相连。` : '',
    ]);
  if (same.length)
    cards.push([134.7, 141.1, '同一天', same.length + ' 个交汇日', '你发出消息时，Operit 也在那一天发布了新版本。']);
  if (project.year === 2026) {
    const stamps: [[number, number], [number, number], [number, number], [number, number]] = [
      [21.14, 25.48],
      [25.7, 30.37],
      [46.86, 52.14],
      [52.72, 57.45],
    ];
    for (const [i, entry] of logbook.entries()) {
      const [a, b] = stamps[i];
      if (entry.month <= lastDate(project.window).month) captions.push([a, b, `${entry.month} 月   ·   ${entry.title}`]);
    }
  }
  // 未留下该类记录时，信纸保留空行，不把未计量的数据读成零。
  const blanks: [start: number, end: number, caption: string][] = [];
  function page(a: number, b: number, name: string, line: string) {
    blanks.push([a, b, name]);
    cards.push([a, b, '还没写下的一页', name, line]);
  }
  if (firstMessage === null) page(73.15, 78.2, '第一行，留给你', '这段时间里，还没有可以展开的第一句话。');
  if (!tokens.total) {
    if (!tokens.requests) page(78.7, 84, '一行字的分量', '还没有模型调用记录。');
    else blanks.push([78.7, 84, '调用']);
  }
  if (!tokens.topModels.some((m) => m.tokens > 0)) page(84.5, 89, '未落笔的星图', '没有可用于比较的模型用量。');
  if (!messages.user) {
    page(89.7, 95.2, '哪一天，适合出发？', '这一年的对话日历还是空的。');
    page(95.7, 100.1, '早晨，或是深夜', '下一次来，不妨告诉我现在几点。');
    page(100.4, 105, '换你写下一句', '给未来的自己，留个问题吧。');
  }
  if (!tools.total) page(105.8, 112.3, '下一件想做的事', '想把哪些重复的步骤交给 Operit？');
  if (!aiWork.durationMs) page(112.85, 121.8, '等第一粒沙落下', '这一页还没有 AI 工作时长记录。');
  if (!memoryMap.stars.length) {
    const works = creations.characterCards + creations.workflows;
    if (works) {
      cards.push([
        123,
        132.8,
        '我的创作',
        groupDigits(works) + ' 件创作',
        `${creations.characterCards} 张角色卡 · ${creations.workflows} 条工作流`,
      ]);
      blanks.push([123, 132.8, '创作']);
    } else page(123, 132.8, '留一粒种子', '你想让 Operit 记住的第一件事是什么？');
  }
  if (!same.length) page(134.7, 141.1, '在下一站相遇', '还没有与正式版发布恰好同日的消息。');
  return { cards, captions, blanks, year: report.year };
}
