// 开发用的模拟用户数据，只由 vite.config.ts 的开发中间件返回，不进入构建产物。
// 每日活跃度用固定 seed 生成，保证每次预览看到的是同一份"年度"。

import type { DailyActivity, MemoryMap, PersonalMarket, TokenMonth, UserReport } from '../src/data/types.ts';

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function pad(value: number): string {
  return value.toString().padStart(2, '0');
}

const COVERAGE_START = '2026-04-20';

function buildDays(): DailyActivity[] {
  const next = random(2026);
  const days: DailyActivity[] = [];
  const start = Date.UTC(2026, 0, 1);
  const end = Date.UTC(2026, 11, 27);
  for (let time = start; time <= end; time += 86_400_000) {
    const date = new Date(time);
    const key = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
    const weekday = date.getUTCDay();
    const season = 0.6 + 0.4 * Math.sin((date.getUTCMonth() / 12) * Math.PI * 2 - 1);
    const active = next() < (weekday === 0 || weekday === 6 ? 0.82 : 0.68);
    if (!active) continue;
    const messages = Math.max(1, Math.round((6 + next() * 54) * season * (next() < 0.06 ? 3.2 : 1)));
    const tokens = key >= COVERAGE_START ? Math.round(messages * (1800 + next() * 3600)) : 0;
    days.push({ date: key, messages, tokens });
  }
  return days;
}

function summarize(days: DailyActivity[]) {
  let longest = { days: 0, start: '', end: '' };
  let runStart = '';
  let runLength = 0;
  let previous = Number.NaN;
  let busiest = { date: '', messages: 0 };
  for (const day of days) {
    const [y, m, d] = day.date.split('-').map(Number);
    const ordinal = Date.UTC(y, m - 1, d) / 86_400_000;
    if (ordinal === previous + 1) {
      runLength += 1;
    } else {
      runLength = 1;
      runStart = day.date;
    }
    previous = ordinal;
    if (runLength > longest.days) longest = { days: runLength, start: runStart, end: day.date };
    if (day.messages > busiest.messages) busiest = { date: day.date, messages: day.messages };
  }
  return { longest, busiest };
}

const days = buildDays();
const summary = summarize(days);
const messageTotal = days.reduce((sum, day) => sum + day.messages, 0);
const hourlyWeight = [62, 31, 14, 6, 2, 1, 4, 18, 96, 210, 302, 288, 196, 240, 318, 342, 300, 268, 230, 346, 498, 612, 704, 410];
const weightTotal = hourlyWeight.reduce((a, b) => a + b, 0);
const byHour = hourlyWeight.map(weight => Math.round(messageTotal * weight / weightTotal));
byHour[22] += messageTotal - byHour.reduce((a, b) => a + b, 0);
const tokenByMonth = Array.from({ length: 12 }, () => 0);
for (const day of days) {
  const month = Number(day.date.slice(5, 7)) - 1;
  tokenByMonth[month] += day.tokens;
}
const tokenTotal = tokenByMonth.reduce((sum, value) => sum + value, 0);

function buildMonths(volumes: number[]): TokenMonth[] {
  const models = ['deepseek-chat', 'gemini-2.5-pro', 'claude-sonnet-4.5'];
  return volumes.map((tokens, month) => {
    const input = Math.round(tokens * (0.8 + 0.02 * (month % 5)));
    const cachedInput = Math.round(input * (0.27 + 0.05 * (month % 6)));
    const requests = Math.round(tokens / 3000);
    return {
      input, output: tokens - input, cachedInput, requests,
      leadingModel: tokens > 0 ? models[month % 3] : null,
      cacheRate: input > 0 ? cachedInput / input : null,
      incomplete: false,
      cost: { currency: 'CNY', known: tokens * 0.000006, unpricedRequests: Math.floor(requests / 15) },
    };
  });
}

const monthDetails = buildMonths(tokenByMonth);
const totalInput = monthDetails.reduce((sum, month) => sum + month.input, 0);
const totalCached = monthDetails.reduce((sum, month) => sum + month.cachedInput, 0);

function buildMemoryMap(): MemoryMap {
  const titles = [
    '毕业论文的研究方向', '每周三的组会', '访谈问题清单', '文献整理方式', '论文初稿', '导师的修改建议',
    '今年想读的书', '读书笔记模板', '每月读两本书', '睡前的阅读习惯', '图书馆借阅日期', '最喜欢的科幻小说',
    '第一次去泳池', '自由泳换气', '周六的训练计划', '泳镜的尺寸', '傍晚跑步的路线', '早起喝水',
    '夜间护眼助手', '写作时的专注模式', '番茄钟工作流', '每日一句', '常用的快捷指令', '给未来自己的信',
  ];
  const stars = titles.map((title, index) => ({
    title, date: `2026-${pad(1 + (index * 3) % 10)}-${pad(index + 1)}`, neighbors: 0,
  }));
  const pairs = [
    [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 5], [2, 4], [3, 7], [4, 5],
    [6, 7], [6, 8], [6, 9], [6, 10], [6, 11], [7, 8], [9, 18], [10, 11],
    [12, 13], [12, 14], [12, 15], [14, 16], [16, 17], [18, 19], [19, 20], [19, 22], [20, 21], [20, 22],
  ];
  const edges = pairs.map(([from, to]) => {
    stars[from].neighbors++;
    stars[to].neighbors++;
    return { from, to };
  });
  return { stars, edges, totalLinks: edges.length };
}

const memoryMap = buildMemoryMap();

export const userReport: UserReport = {
  schemaVersion: 1,
  year: 2026,
  generatedAt: '2026-12-27T22:09:15+08:00',
  window: { start: '2026-01-01T00:00:00+08:00', end: '2026-12-27T22:09:15+08:00', timeZone: 'Asia/Shanghai' },
  install: { firstInstallAt: '2025-08-14T21:37:12+08:00' },
  github: { login: 'luojiaping', id: 10000001 },
  tokens: {
    coverageStart: `${COVERAGE_START}T09:12:44+08:00`,
    total: tokenTotal,
    input: totalInput,
    output: tokenTotal - totalInput,
    cachedInput: totalCached,
    requests: monthDetails.reduce((sum, month) => sum + month.requests, 0),
    cacheRate: totalCached / totalInput,
    incomplete: false,
    cost: {
      currency: 'CNY',
      known: monthDetails.reduce((sum, month) => sum + month.cost.known, 0),
      unpricedRequests: monthDetails.reduce((sum, month) => sum + month.cost.unpricedRequests, 0),
    },
    byMonth: tokenByMonth,
    monthDetails,
    topModels: [
      { model: 'deepseek-chat', tokens: Math.round(tokenTotal * 0.52), requests: 2402 },
      { model: 'gemini-2.5-pro', tokens: Math.round(tokenTotal * 0.27), requests: 1120 },
      { model: 'claude-sonnet-4.5', tokens: Math.round(tokenTotal * 0.12), requests: 640 },
    ],
  },
  messages: { user: messageTotal, ai: 7412, chatsCreated: 486, regenerations: 214, favorites: 37 },
  conversation: {
    textMessages: Math.round(messageTotal * .92), characters: 186427, longest: 2834, questions: 1362,
    phrases: [{ text: '继续', count: 186 }, { text: '再想想', count: 72 }, { text: '帮我整理一下', count: 49 }],
  },
  memoryMap,
  activity: {
    days,
    activeDays: days.filter((day) => day.messages > 0).length,
    longestStreak: summary.longest,
    busiestDay: summary.busiest,
  },
  hours: {
    byHour,
    latestNight: '2026-03-14T03:42:18+08:00',
  },
  firstMessage: {
    at: '2026-01-01T00:07:31+08:00',
    text: '新年快乐！帮我把今年的目标整理成一张清单吧：读完 24 本书、学会游泳、把 Operit 的工作流全部用起来。',
    chatTitle: '2026 新年计划',
  },
  longestChat: { title: '毕业论文陪跑计划', messages: 1284 },
  topCharacter: { name: '小夜', messages: 2316, chats: 58 },
  aiWork: { durationMs: 149_160_000, longestReplyTokens: 12804, coverageStart: `${COVERAGE_START}T09:12:44+08:00` },
  tools: {
    total: 9436,
    top: [
      { name: 'read_file', count: 2140 },
      { name: 'web_search', count: 1804 },
      { name: 'execute_shell', count: 1212 },
      { name: 'visit_web', count: 903 },
      { name: 'tap', count: 611 },
    ],
  },
  creations: { memories: memoryMap.stars.length, characterCards: 6, workflows: 9 },
};

// 只模拟画幅与节点密度，不使用设备上的记忆标题、日期或关系。
function withMemories(n: number, pairs: number[][]): UserReport {
  const stars = Array.from({ length: n }, (_, i) => ({
    title: i === 0 ? '在旧相册里找回那次沿着海岸线的旅行计划' : memoryMap.stars[i % memoryMap.stars.length].title,
    date: `2026-${pad(1 + Math.floor((i * 12) / n))}-${pad(1 + ((i * 7) % 23))}`,
    neighbors: 0,
  }));
  const edges = pairs.map(([a, b]) => {
    const from = Math.min(a, b),
      to = Math.max(a, b);
    stars[from].neighbors++;
    stars[to].neighbors++;
    return { from, to };
  });
  return {
    ...userReport,
    creations: { ...userReport.creations, memories: n },
    memoryMap: { stars, edges, totalLinks: edges.length },
  };
}

export const sparseReport = withMemories(7, [
  [0, 1],
  [0, 2],
  [0, 3],
  [4, 5],
]);
export const singleReport = withMemories(1, []);
export const denseReport = withMemories(
  160,
  Array.from({ length: 160 }, (_, i) => [
    [i, (i + 1) % 160],
    [i, (i + 16) % 160],
  ]).flat(),
);

// 星图只包含 160 条。图外 40 条中有一条和首条相连。
export const limitedReport: UserReport = {
  ...denseReport,
  creations: { ...denseReport.creations, memories: 200 },
  memoryMap: {
    ...denseReport.memoryMap,
    stars: denseReport.memoryMap.stars.map((star, i) => ({ ...star, neighbors: star.neighbors + Number(i === 0) })),
    totalLinks: denseReport.memoryMap.totalLinks + 1,
  },
};

// 同一天的多条长标题与无记忆的创作者，分别检查日期辨识和独立的创作入口。
export const journalReport: UserReport = {
  ...sparseReport,
  memoryMap: {
    ...sparseReport.memoryMap,
    stars: sparseReport.memoryMap.stars.map((s, i) => ({
      ...s,
      date: '2026-12-17',
      title: [
        '事件：把散落在旧相册里的海岸旅行路线整理成下一次出发前能用的清单',
        '事件：核对最终的路线图与返程时间',
        '偏好：在海边找人少的地方看日落',
        '计划：把几天的照片装订成小册子',
        '整理访谈记录',
        '准备论文答辩',
        '读完一本小说',
      ][i],
    })),
  },
};

export const creatorReport: UserReport = {
  ...userReport,
  creations: { memories: 0, characterCards: 6, workflows: 9 },
  memoryMap: { stars: [], edges: [], totalLinks: 0 },
};

export const guestUserReport: UserReport = { ...userReport, github: null };

export const emptyUserReport: UserReport = {
  ...userReport,
  install: { firstInstallAt: '2026-11-03T10:12:00+08:00' },
  github: null,
  tokens: {
    coverageStart: null,
    total: 0,
    input: 0,
    output: 0,
    cachedInput: 0,
    requests: 0,
    cost: { currency: 'CNY', known: 0, unpricedRequests: 0 },
    byMonth: Array.from({ length: 12 }, () => 0),
    monthDetails: buildMonths(Array(12).fill(0)),
    cacheRate: null,
    incomplete: false,
    topModels: [],
  },
  messages: { user: 0, ai: 0, chatsCreated: 0, regenerations: 0, favorites: 0 },
  conversation: null,
  memoryMap: { stars: [], edges: [], totalLinks: 0 },
  activity: { days: [], activeDays: 0, longestStreak: null, busiestDay: null },
  hours: { byHour: Array.from({ length: 24 }, () => 0), latestNight: null },
  firstMessage: null,
  longestChat: null,
  topCharacter: null,
  aiWork: { durationMs: 0, longestReplyTokens: 0, coverageStart: null },
  tools: { total: 0, top: [] },
  creations: { memories: 0, characterCards: 0, workflows: 0 },
};

// 只有调用记录，服务商没有返回用量，也没有定价。
const unmetered = {
  input: 0, output: 0, cachedInput: 0, requests: 19, cacheRate: null, incomplete: true,
  cost: { currency: 'CNY', known: 0, unpricedRequests: 19 },
} satisfies Omit<TokenMonth, 'leadingModel'>;

export const unmeteredUserReport: UserReport = {
  ...emptyUserReport,
  tokens: {
    ...emptyUserReport.tokens,
    ...unmetered,
    coverageStart: '2026-12-04T08:38:00+08:00',
    topModels: [{ model: 'demo-model', tokens: 0, requests: 19 }],
    monthDetails: emptyUserReport.tokens.monthDetails.map((m, i) =>
      i === 11 ? { ...unmetered, leadingModel: null } : m),
  },
  activity: {
    ...emptyUserReport.activity,
    days: [{ date: '2026-12-04', messages: 0, tokens: 0 }],
  },
};

export const yearEndUserReport: UserReport = {
  ...userReport,
  generatedAt: '2027-01-03T08:00:00+08:00',
  install: { firstInstallAt: '2026-01-01T05:00:00+08:00' },
  window: { ...userReport.window, end: '2027-01-01T00:00:00+08:00' },
};

export const personalMarket: PersonalMarket = {
  entries: 3,
  downloads: 12480,
  likes: 96,
  titles: ['夜间护眼助手', '番茄钟工作流', '每日一句'],
};
