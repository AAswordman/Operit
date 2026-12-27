import { bridge } from '../bridge.ts';
import { compactCount, groupDigits, pad2, percentText } from '../data/format.ts';
import type { UserReport } from '../data/types.ts';
import { el } from '../sketch/svg.ts';
import { monthDay } from '../data/dates.ts';
import { iconButton } from './reading.ts';
import { vignettes } from './vignettes.ts';
import { band } from '../world/path.ts';
import type { World } from '../world/world.ts';
import type { FrameInfo } from './flow.ts';

interface Overlay {
  cue: { id: string };
  stat: HTMLElement;
  copy: HTMLElement;
}

/** 表针和行星都按同一帧的相机投影选择，画面发生偏移时触点也跟着移动。 */
export function observatory(
  stage: HTMLElement,
  world: World,
  user: UserReport,
  lines: Overlay[],
  invalidate: () => void,
) {
  const pictures = vignettes(stage, user);
  const state = world.personal;
  if (state === null) throw new Error('个人篇尚未装入');
  const meeting = state.meeting;
  const length = meeting.entries.length;
  const date = el('strong');
  const note = el('span');
  const tag = el('div', 'day-detail', [date, note]);
  tag.setAttribute('aria-live', 'polite');
  const mark = el('i', 'date-mark');
  const dial = el('div', 'date-dial');
  const choose = (index: number) => {
    meeting.index = (index + length) % length;
    bridge.haptic('tick');
    invalidate();
  };
  if (length > 1) dial.append(iconButton('back', '上一个交汇日', () => choose(meeting.index - 1)));
  dial.append(tag);
  if (length > 1) dial.append(iconButton('next', '下一个交汇日', () => choose(meeting.index + 1)));
  dial.hidden = mark.hidden = true;
  if (length > 0) stage.append(mark, dial);
  let lastDay = -1;
  const models = lines.find((item) => item.cue.id === 'models');
  const clock = lines.find((item) => item.cue.id === 'clock');
  const { tokens, hours } = user;
  const rank = tokens.topModels.filter((m) => m.tokens > 0);
  const annotation = el('div', 'optics');
  annotation.hidden = true;
  stage.append(annotation);
  const key = el('div', 'spectrum');
  key.hidden = true;
  stage.append(key);
  if (!tokens.incomplete && tokens.total > 0) {
    const item = (name: string, n: number, ink: string) => {
      const label = el('span', '', [name + ' ' + percentText(n, tokens.total)]);
      label.style.setProperty('--shade', ink);
      key.append(label);
    };
    if (tokens.cacheRate === null) item('输入', tokens.input, '#5ddffc');
    else {
      item('非缓存输入', tokens.input - tokens.cachedInput, '#5ddffc');
      item('缓存', tokens.cachedInput, '#72ffbc');
    }
    item('输出', tokens.output, '#ffb651');
  }
  const modelHint = '轻触行星，查看各模型用量';
  const clockHint = '点表盘查时段，点中心回到高峰';
  const selectModel = (i: number) => {
    if (models === undefined) return;
    const m = rank[i];
    models.stat.textContent = m.model;
    models.stat.classList.toggle('long', m.model.length > 7);
    models.copy.textContent = `${groupDigits(m.requests)} 次调用，${compactCount(m.tokens)} 个 Token，占已知用量的 ${percentText(m.tokens, tokens.total)}。`;
  };
  let shownHour = hours.byHour.indexOf(Math.max(...hours.byHour));
  const selectHour = (hour: number) => {
    if (clock === undefined) return;
    clock.stat.textContent = `${pad2(hour)}:00`;
    clock.copy.textContent = `这个小时，你发来 ${groupDigits(hours.byHour[hour])} 条消息，占记录的 ${percentText(hours.byHour[hour], user.messages.user)}。`;
    shownHour = hour;
  };
  return {
    point(x: number, y: number, f: FrameInfo) {
      const personal = world.personal;
      if (personal === null) return;
      if (length && Math.abs(f.position - 17) < 0.3 && personal.rings) {
        const ring = personal.rings;
        let nearest = 28;
        let picked = -1;
        for (let i = 0; i < length; i++) {
          const point = world.project(ring.point(i));
          const distance = Math.hypot((point.x + 1) * 0.5 * f.width - x, (1 - point.y) * 0.5 * f.height - y);
          if (distance < nearest) {
            nearest = distance;
            picked = i;
          }
        }
        if (picked >= 0) choose(picked);
      }
      if (models && Math.abs(f.position - 10) < 0.36 && personal.tokens) {
        const picked = personal.tokens.nearest(x, y, f.width, f.height, world.camera);
        if (picked >= 0) {
          selectModel(picked);
          bridge.haptic('tick');
        }
      }
      if (clock && Math.abs(f.position - 12) < 0.36 && personal.diaryWorld) {
        const hit = personal.diaryWorld.hourAt(x, y, f.width, f.height, world.camera);
        if (hit !== null) {
          personal.diaryWorld.choose(hit);
          bridge.haptic('tick');
        }
      }
    },
    update(f: FrameInfo) {
      const t = f.position;
      pictures(t, f.reduced);
      if (length) {
        const opacity = band(t, 16.56, 16.86, 17.17, 17.41);
        dial.hidden = mark.hidden = opacity <= 0.025;
        if (!dial.hidden && state.rings !== null) {
          const i = meeting.index;
          const p = world.project(state.rings.point(i));
          const x = (1 + p.x) * f.width * 0.5,
            y = (1 - p.y) * f.height * 0.5;
          mark.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
          dial.style.opacity = mark.style.opacity = String(opacity);
          dial.inert = opacity < 0.7;
          if (i !== lastDay) {
            lastDay = i;
            const entry = meeting.entries[i];
            date.textContent = `${monthDay(entry.date)}   ·   ${entry.tags.join('、')}`;
            note.textContent = `当天你发出了 ${groupDigits(entry.messages)} 条消息`;
          }
        }
      }
      const planet = !!models && Math.abs(t - 10) < 0.36;
      const hour = !!clock && Math.abs(t - 12) < 0.36;
      if (hour && state.diaryWorld !== null && shownHour !== state.diaryWorld.selected)
        selectHour(state.diaryWorld.selected);
      annotation.hidden = !planet && !hour;
      if (!annotation.hidden) {
        const words = planet ? modelHint : clockHint;
        if (annotation.textContent !== words) annotation.textContent = words;
        annotation.style.opacity = String(
          band(t, planet ? 9.64 : 11.64, planet ? 9.83 : 11.83, planet ? 10.17 : 12.17, planet ? 10.36 : 12.36),
        );
      }
      key.hidden = !key.childElementCount || Math.abs(t - 9) > 0.42;
      if (!key.hidden) key.style.opacity = String(band(t, 8.58, 8.79, 9.21, 9.42));
    },
  };
}
