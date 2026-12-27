import type { UserReport } from '../data/types.ts';
import { lastDate } from '../data/dates.ts';
import { pad2, groupDigits } from '../data/format.ts';
import { el, svgRoot, svgEl } from '../sketch/svg.ts';
import { band, TAU } from '../world/path.ts';
import { bridge } from '../bridge.ts';
import { iconButton } from './reading.ts';

// 未提供用量的调用有独立的月份刻度。每条圆弧的长度只取该月的调用数，不估算 Token。
function calls(user: UserReport) {
  const months = user.tokens.monthDetails.slice(0, lastDate(user.window).month).map((m) => m.requests);
  const peak = Math.max(...months);
  const active = months.flatMap((n, i) => (n ? [i] : []));
  const svg = svgRoot(320, 320, 'month-rose');
  const pointer = svgEl('g');
  function ray(i: number, r: number) {
    const a = (i / 12 - 0.25) * TAU;
    return { x: 160 + r * Math.cos(a), y: 160 + r * Math.sin(a) };
  }
  for (const r of [79, 94, 109, 124]) {
    svg.append(
      svgEl('circle', {
        cx: 160,
        cy: 160,
        r,
        fill: 'none',
        stroke: '#82c5c7',
        opacity: 0.26,
        'stroke-dasharray': r === 124 ? '2 4' : '1 3',
      }),
    );
  }
  for (let j = 0; j < 120; j++) {
    const start = ray(j / 10, 128),
      end = ray(j / 10, j % 10 === 0 ? 137 : 131);
    svg.append(
      svgEl('line', {
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        stroke: '#efc985',
        'stroke-width': j % 10 === 0 ? 1.2 : 0.8,
        opacity: j % 10 === 0 ? 1 : 0.45,
      }),
    );
  }
  for (let i = 0; i < 12; i++) {
    const { x, y } = ray(i, 146);
    const name = svgEl('text', {
      x,
      y: y + 4.3,
      'text-anchor': 'middle',
      'font-size': 12,
      fill: i < months.length ? '#eddbb8' : '#8ea1ae',
    });
    name.textContent = pad2(i + 1);
    svg.append(name);
  }
  const petals = months.map((n, i) => {
    const arc = svgEl('g');
    for (let j = 0; j < 17; j++) {
      const a = i + (j - 8) * 0.042;
      const first = ray(a, 79),
        end = ray(a, 79 + ((44 * n) / peak) * Math.cos((j - 8) * 0.128));
      arc.append(
        svgEl('line', {
          x1: first.x,
          y1: first.y,
          x2: end.x,
          y2: end.y,
          'stroke-width': 2.4,
          stroke: 'currentColor',
          'stroke-linecap': 'round',
        }),
      );
    }
    if (n) svg.append(arc);
    return arc;
  });
  svg.append(pointer);
  const area = el('div', 'rose-number');
  const flower = el('div', 'call-face', [svg, area]);
  const buttons = el('div', 'rose-controls');
  const counter = el('div', 'call-counts', [flower, buttons]);
  let slot = active.indexOf(months.indexOf(peak));
  function read(step: number) {
    slot = (slot + step + active.length) % active.length;
    const i = active[slot];
    pointer.setAttribute('transform', `rotate(${i * 30} 160 160)`);
    const star = svgEl('path', {
      d: 'M160 78Q161 88 171 89Q161 90 160 100Q159 90 149 89Q159 88 160 78',
      fill: '#ffdc8a',
    });
    pointer.replaceChildren(star);
    petals.forEach((arm, k) => arm.setAttribute('color', k === i ? '#ffc86b' : '#6ed9dc'));
    area.replaceChildren(
      el('span', '', [`${i + 1} 月`]),
      el('strong', '', [groupDigits(months[i])]),
      el('span', '', ['次调用']),
    );
    if (step) bridge.haptic('tick');
  }
  area.setAttribute('aria-live', 'polite');
  if (active.length > 1)
    buttons.append(
      iconButton('back', '上一个有调用的月份', () => read(-1)),
      iconButton('next', '下一个有调用的月份', () => read(1)),
    );
  read(0);
  return counter;
}

function craft(user: UserReport) {
  const page = el('div', 'craft-pair');
  for (const [i, label] of ['角色卡', '工作流'].entries()) {
    const n = i ? user.creations.workflows : user.creations.characterCards;
    if (!n) continue;
    const drawing = svgRoot(104, 104, 'craft-mark');
    const color = i ? '#92e3db' : '#ffe0a3';
    drawing.append(
      svgEl('circle', { cx: 52, cy: 52, r: 44, fill: 'none', stroke: color, opacity: 0.38, 'stroke-dasharray': '1 2' }),
    );
    if (i) {
      drawing.append(
        svgEl('path', {
          d: 'M24 55C46 54 39 24 60 28S80 67 58 76Q31 85 24 55',
          fill: 'none',
          stroke: color,
          'stroke-width': 2,
        }),
      );
      for (const [x, y] of [
        [24, 55],
        [60, 28],
        [58, 76],
      ])
        drawing.append(svgEl('circle', { cx: x, cy: y, r: 7, stroke: color, fill: '#154859', 'stroke-width': 3 }));
    } else {
      drawing.append(svgEl('circle', { cx: 52, cy: 39, r: 12, stroke: color, fill: 'none', 'stroke-width': 2.4 }));
      drawing.append(
        svgEl('path', {
          d: 'M27 75C31 49 73 49 77 75ZM69 21Q69 31 80 31Q69 32 69 43Q68 32 58 31Q68 31 69 21',
          fill: color,
        }),
      );
    }
    page.append(el('div', 'craft-item', [drawing, el('strong', '', [groupDigits(n)]), el('span', '', [label])]));
  }
  return page;
}

export function vignettes(stage: HTMLElement, user: UserReport) {
  const panels: { at: number; node: HTMLElement }[] = [];
  if (user.tokens.requests > 0 && user.tokens.total === 0) panels.push({ at: 9, node: calls(user) });
  if (!user.memoryMap.stars.length && (user.creations.characterCards || user.creations.workflows))
    panels.push({ at: 16, node: craft(user) });
  for (const part of panels) {
    part.node.hidden = true;
    part.node.classList.add('vignette');
    stage.append(part.node);
  }
  return (t: number, reduced: boolean) => {
    for (const { node, at } of panels) {
      const d = t - at;
      const opacity = band(d, -0.59, -0.25, 0.27, 0.55);
      node.hidden = opacity <= 0.01;
      if (node.hidden) continue;
      node.inert = opacity < 0.65;
      node.style.opacity = String(opacity);
      node.style.transform = reduced ? 'none' : `scale(${1 + d * 0.52}) rotate(${d * d * 18}deg)`;
    }
  };
}
