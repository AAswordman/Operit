import { bridge, type PosterAction } from '../bridge.ts';
import { lastDate, monthDay, togetherDays } from '../data/dates.ts';
import { compactCount, groupDigits } from '../data/format.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import type { Imprint } from '../world/atlas.ts';
import type { World } from '../world/world.ts';
import type { Flow } from './flow.ts';
import { calendar, peakHour } from './numbers.ts';
import { button, chapter, sub, smallPrint, type Reader } from './reading.ts';

function printData(project: ProjectReport, user: UserReport, hourly: boolean, names: boolean): Imprint {
  const { tokens, messages, tools, activity } = user;
  const stats: Imprint['stats'] = [];
  const notes: string[] = [];
  const peak = peakHour(user.hours.byHour);
  let wave: number[];
  let end = lastDate(user.window);
  let kind: string;
  let name: string;
  let verse: string;
  if (activity.activeDays > 0) {
    wave = hourly ? user.hours.byHour : calendar(user).days.map((day) => day.messages);
    kind = hourly ? '各小时消息量' : '每日消息量';
    name = peak.name;
    verse = `这一年，你最常在 ${peak.hour} 点开口`;
    stats.push(
      { value: groupDigits(activity.activeDays), label: '天有对话' },
      { value: compactCount(messages.user), label: '条发出的消息' },
    );
  } else if (tokens.total > 0 || tokens.requests > 0) {
    name = '星海来客';
    verse = '纸船载着你留下的微光';
    if (tokens.total > 0) {
      wave = calendar(user).days.map((d) => d.tokens);
      kind = '每日已知 Token';
    } else {
      wave = tokens.monthDetails.slice(0, end.month).map((m) => m.requests);
      kind = '每月模型调用';
    }
    stats.push({ value: groupDigits(tokens.requests), label: '次模型调用' });
  } else {
    end = lastDate(project.window);
    wave = project.stars.byMonth.slice(0, end.month);
    kind = '每月新增留存星标';
    name = '初见星河';
    verse = '第一句话，留给下一次相遇';
    stats.push(
      { value: groupDigits(project.commits.total), label: '次项目提交' },
      { value: groupDigits(project.stars.atEnd), label: '颗 GitHub 星标' },
      { value: groupDigits(project.releases.formal.length + project.releases.patchCount), label: '次版本更新' },
      { value: compactCount(project.market.downloads), label: '插件累计下载' },
    );
  }
  if (tokens.total > 0)
    stats.push({ value: compactCount(tokens.total), label: tokens.incomplete ? '已知 Token' : 'Token' });
  if (tools.total > 0) stats.push({ value: compactCount(tools.total), label: '次工具调用' });
  if (messages.chatsCreated > 0) stats.push({ value: groupDigits(messages.chatsCreated), label: '个新对话' });
  if (names) {
    const model = tokens.topModels[0];
    if (model !== undefined && model.tokens > 0) notes.push(`用量最高的模型 · ${model.model}`);
    if (user.longestChat !== null) notes.push(`聊得最多 · ${user.longestChat.title}`);
    if (user.topCharacter !== null) notes.push(`常聊角色 · ${user.topCharacter.name}`);
  }
  const together = togetherDays(user);
  const footer = together > 0 ? `和 Operit 一起走过 ${groupDigits(together)} 天` : '下一程，见';
  return { name, verse, stats: stats.slice(0, 4), notes, footer, wave, caption: `${kind}    /    截至 ${monthDay(end)}` };
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

export function ending(
  root: HTMLElement,
  project: ProjectReport,
  user: UserReport,
  world: World,
  flow: Flow,
  reader: Reader,
) {
  let names = false;
  let hourly = false;
  let capturing = false;
  const print = () => {
    world.land.print(printData(project, user, hourly, names));
    flow.invalidate();
  };
  const actions = el('div', 'ending');
  actions.dataset.control = '';
  const toast = el('p', 'notice');
  toast.setAttribute('role', 'status');
  const option = (label: string, caption: string, checked: boolean, change: (yes: boolean) => void) => {
    const check = el('input');
    check.type = 'checkbox';
    check.checked = checked;
    check.addEventListener('change', () => {
      change(check.checked);
      print();
    });
    return el('label', 'option', [el('span', '', [el('strong', '', [label]), el('small', '', [caption])]), check]);
  };
  const edit = () => {
    const preview = printData(project, user, hourly, names);
    const previewText = el('p', 'note');
    const curve = el('div', 'print-chart');
    const extra = el('p', 'note');
    const sync = () => {
      const data = printData(project, user, hourly, names);
      const peak = Math.max(1, ...data.wave);
      curve.replaceChildren(
        ...data.wave.map((n) => {
          const line = el('i');
          line.style.height = `${(n * 100) / peak}%`;
          if (n === peak) line.className = 'high';
          return line;
        }),
      );
      previewText.textContent = data.caption;
      extra.textContent = data.notes.join('\n');
      extra.hidden = !extra.textContent;
    };
    sync();
    const settings = [chapter(sub('海报上的曲线'), curve, previewText, extra)];
    if (user.activity.activeDays > 0)
      settings.push(
        option('按小时显示', '关闭后显示每天发出的消息量', hourly, (yes) => {
          hourly = yes;
          sync();
        }),
      );
    if (user.longestChat !== null || user.topCharacter !== null || user.tokens.topModels.some((m) => m.tokens > 0)) {
      settings.push(
        option('展示名称', '包括有记录的模型名、聊天标题和角色名', names, (yes) => {
          names = yes;
          sync();
        }),
      );
    }
    settings.push(
      smallPrint('记忆标题、对话短句和第一句话始终保密。关闭此页即可查看要分享的海报。', 'lock'),
      button('查看海报', () => reader.panel.close(), 'primary-action'),
    );
    reader.show({ motif: 'print', title: '海报装帧', value: preview.name, unit: '', series: preview.wave }, ...settings);
  };
  const capture = async (action: PosterAction) => {
    if (capturing) return;
    capturing = true;
    toast.textContent = '';
    try {
      flow.freezeEnd();
      await nextFrame();
      await nextFrame();
      const result = await bridge.capturePoster(action, world.posterBounds());
      toast.textContent = result.message;
      if (result.ok) bridge.haptic('success');
    } catch (error) {
      console.error('[annual-report] 海报导出失败', error);
      toast.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      flow.resume();
      capturing = false;
    }
  };
  actions.append(
    button('装帧', edit, 'end-text'),
    button('保存图片', () => void capture('save'), 'save'),
    button('分享', () => void capture('share'), 'end-text'),
    button(
      '重看',
      () => {
        toast.textContent = '';
        flow.go(0);
      },
      'end-text',
    ),
  );
  root.append(actions, toast);
  print();
  return (t: number) => {
    actions.hidden = t < 17.97;
    toast.hidden = t < 17.97;
    if (t < 17.97 && toast.textContent) toast.textContent = '';
  };
}
