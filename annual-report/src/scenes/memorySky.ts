import { groupDigits, localDate } from '../data/format.ts';
import type { MemoryMap } from '../data/types.ts';
import type { SceneSpec } from '../deck/deck.ts';
import { sparkle, star } from '../sketch/doodles.ts';
import { pen } from '../sketch/pen.ts';
import { el, svgEl, svgRoot } from '../sketch/svg.ts';
import { insightScene } from './insight.ts';

function nightCover(): SVGSVGElement {
  const art = svgRoot(280, 230);
  const orbit = pen.ellipse(140, 115, 242, 98, { seed: 4601, stroke: 'sky', strokeWidth: 1.5 });
  orbit.setAttribute('transform', 'rotate(-24 140 115)');
  art.append(
    pen.circle(140, 115, 160, { seed: 4602, stroke: 'lavender', fill: 'lavender', fillStyle: 'hachure', hachureGap: 9 }),
    orbit,
    star(140, 115, 57, 'yellow', 4603),
    sparkle(46, 56, 11, 'star', 4604),
    sparkle(225, 174, 14, 'mint', 4605),
    star(218, 48, 12, 'star', 4606),
    star(79, 187, 8, 'pink', 4607),
  );
  return art;
}

// 固定起点让同一份数据重复打开时布局一致。关联把两颗星拉近，斥力留出点按空间。
function layout(map: MemoryMap) {
  const count = map.stars.length;
  const points = map.stars.map((_, index) => {
    const radius = Math.sqrt(index / count);
    const angle = index * 2.4;
    return { x: Math.cos(angle) * radius * 145, y: Math.sin(angle) * radius * 96 };
  });
  const spacing = Math.min(86, 236 / Math.sqrt(count));
  for (let pass = 0; pass < 48; pass++) {
    for (const { from, to } of map.edges) {
      const a = points[from];
      const b = points[to];
      const pull = (1 - pass / 48) * 0.065 / Math.sqrt(Math.max(map.stars[from].neighbors, map.stars[to].neighbors));
      const dx = (a.x - b.x) * pull;
      const dy = (a.y - b.y) * pull;
      a.x -= dx;
      a.y -= dy;
      b.x += dx;
      b.y += dy;
    }
    for (let i = 0; i < count; i++) {
      const a = points[i];
      for (let j = i + 1; j < count; j++) {
        const b = points[j];
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const distance = Math.sqrt(dx * dx + dy * dy);
        if (distance >= spacing) continue;
        const push = 0.45 * (spacing - distance) / Math.max(distance, 0.01);
        a.x += dx * push;
        a.y += dy * push;
        b.x -= dx * push;
        b.y -= dy * push;
      }
      a.x = Math.max(-144, Math.min(144, a.x));
      a.y = Math.max(-95, Math.min(95, a.y));
    }
  }
  return points.map(point => ({ x: 160 + point.x, y: 112 + point.y }));
}

export function memorySkyScene(map: MemoryMap, count: number, kicker: string): SceneSpec {
  return insightScene({
    id: 'memory-sky', surface: 'night', kicker, seed: 4600,
    title: '这一年，记忆长成了\n{{你的星图}}',
    prompt: '点亮记忆星图', cover: nightCover,
    content() {
      const points = layout(map);
      const field = el('div', 'memory-field');
      field.style.setProperty('--star-size', `${Math.min(38, 196 / Math.sqrt(points.length))}px`);
      const wires = svgRoot(320, 224, 'memory-wires');
      const paths = map.edges.map(({ from, to }) => {
        const a = points[from];
        const b = points[to];
        return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      });
      const highlight = svgEl('path', { class: 'memory-highlight' });
      wires.append(svgEl('path', { d: paths.join('') }), highlight);
      field.append(wires);
      const details = el('div', 'memory-detail');
      details.setAttribute('aria-live', 'polite');
      let selected = 0;
      const buttons = points.map(({ x, y }, index) => {
        const item = map.stars[index];
        const button = el('button', 'memory-star');
        button.type = 'button';
        button.style.left = `${x / 320 * 100}%`;
        button.style.top = `${y / 224 * 100}%`;
        button.setAttribute('aria-label', `查看 ${item.date} 的记忆`);
        const icon = svgRoot(28, 28);
        const radius = Math.min(12, 4 + Math.sqrt(item.neighbors) * 2);
        icon.append(star(14, 14, radius, item.neighbors > 0 ? 'star' : 'sky', 4700 + index));
        button.append(icon);
        button.addEventListener('click', () => focusStar(index));
        field.append(button);
        return button;
      });

      function focusStar(index: number): void {
        selected = index;
        const item = map.stars[index];
        const date = localDate(item.date);
        const adjacent = new Set<number>();
        const active = paths.filter((_, edgeIndex) => {
          const { from, to } = map.edges[edgeIndex];
          if (from !== index && to !== index) return false;
          adjacent.add(from === index ? to : from);
          return true;
        });
        highlight.setAttribute('d', active.join(''));
        buttons.forEach((button, i) => {
          button.setAttribute('aria-pressed', String(i === index));
          button.classList.toggle('is-adjacent', adjacent.has(i));
        });
        const what = el('strong', 'memory-title', [item.title]);
        const when = `${date.month} 月 ${date.day} 日 · 关联了 ${groupDigits(item.neighbors)} 条年度记忆`;
        details.replaceChildren(what, el('span', 'caption', [when]));
      }

      const navigator = el('div', 'memory-navigator', [details]);
      if (buttons.length > 1) {
        const previous = el('button', '', ['‹']);
        const next = el('button', '', ['›']);
        previous.setAttribute('aria-label', '上一条记忆');
        next.setAttribute('aria-label', '下一条记忆');
        previous.addEventListener('click', () => focusStar((selected + buttons.length - 1) % buttons.length));
        next.addEventListener('click', () => focusStar((selected + 1) % buttons.length));
        navigator.prepend(previous);
        navigator.append(next);
      }
      focusStar(0);
      const hint = map.stars.length < count
        ? `选取关联最多的 ${map.stars.length} 颗，点星星看记忆`
        : '一颗星是一条记忆，点星星看它的故事';
      return el('div', 'memory-sky', [
        el('div', 'memory-totals', [`${groupDigits(count)} 条新记忆 · ${groupDigits(map.totalLinks)} 对相连`]),
        field, navigator, el('div', 'caption', [hint]),
      ]);
    },
  });
}
