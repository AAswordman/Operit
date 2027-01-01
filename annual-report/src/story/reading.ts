import { bridge } from '../bridge.ts';
import { el, svgEl, svgRoot } from '../sketch/svg.ts';
import { illustrate, type Cover } from './plate.ts';

export function button(label: string, click: () => void, className = 'action') {
  const item = el('button', className, [label]);
  item.type = 'button';
  item.addEventListener('click', click);
  return item;
}

type IconName =
  | 'close'
  | 'next'
  | 'back'
  | 'star'
  | 'clock'
  | 'calendar'
  | 'lock'
  | 'check'
  | 'book'
  | 'arrow'
  | 'layers'
  | 'chart';
const glyphs: Record<IconName, string> = {
  close: 'M5 5L19 19M19 5L5 19',
  next: 'M9 5L16 12L9 19',
  back: 'M15 5L8 12L15 19',
  star: 'M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2Z',
  clock: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 15',
  calendar: 'M6 3V7M18 3V7M3 10H21M5 5H19Q21 5 21 7V19Q21 21 19 21H5Q3 21 3 19V7Q3 5 5 5Z M7 14H9M13 14H15M7 17H9',
  lock: 'M6 10H18Q20 10 20 12V19Q20 21 18 21H6Q4 21 4 19V12Q4 10 6 10ZM7 10V7A5 5 0 0 1 17 7V10M12 14V17',
  check: 'M4 12L10 18L20 6',
  book: 'M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20',
  arrow: 'M5 19L19 5M6 5H19V18',
  layers: 'M2 8L12 3L22 8L12 13L2 8M2 12L12 17L22 12M2 16L12 21L22 16',
  chart: 'M4 20V13M12 20V4M20 20V9',
};
export function icon(name: IconName) {
  const s = svgRoot(24, 24, 'ink-icon');
  s.append(
    svgEl('path', {
      d: glyphs[name],
      stroke: 'currentColor',
      'stroke-width': 1.65,
      fill: 'none',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    }),
  );
  return s;
}
export function iconButton(name: IconName, label: string, click: () => void) {
  const action = button('', click, 'round-control');
  action.append(icon(name));
  action.setAttribute('aria-label', label);
  return action;
}
export function link(label: string, action: () => void) {
  const b = button('', action, 'inside-link');
  b.append(el('span', '', [label]), icon('next'));
  return b;
}

export function rows(items: [string, string][]) {
  const group = el('dl', 'readings');
  for (const [label, value] of items) group.append(el('div', 'pair', [el('dt', '', [label]), el('dd', '', [value])]));
  return group;
}
export function stats(...items: [string, string][]) {
  const group = el('dl', 'figures');
  for (const [key, v] of items) group.append(el('div', 'figure', [el('dt', '', [key]), el('dd', '', [v])]));
  return group;
}

export const note = (body: string) => el('p', 'note', [body]);
export const sub = (name: string, caption = '') => el('h3', 'sub', [el('span', '', [name]), el('small', '', [caption])]);
export const chapter = (...children: HTMLElement[]) => el('section', 'chapter', children);
export const smallPrint = (message: string | Text, mark: IconName = 'book') =>
  el('aside', 'small-print', [icon(mark), el('span', '', [message])]);
export function quote(text: string, signature: string) {
  return el('figure', 'excerpt', [el('blockquote', '', [text]), el('figcaption', '', [signature])]);
}
export function segments(items: string[], set: (i: number) => void, initial = 0) {
  const group = el('div', 'tabs');
  const all = items.map((label, i) =>
    button(
      label,
      () => {
        if (i === initial) return;
        initial = i;
        all.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
        set(i);
      },
      'tab',
    ),
  );
  all.forEach((b, i) => b.setAttribute('aria-pressed', String(initial === i)));
  group.append(...all);
  return group;
}
export function rank(items: { title: string; label: string; value: number; display: string }[], max: number) {
  const list = el('ol', 'ranking');
  items.forEach((item, i) => {
    const fill = el('i');
    fill.style.width = `${(100 * item.value) / Math.max(1, max)}%`;
    const legend = el('div', 'rank-key', [el('strong', '', [item.title]), el('span', '', [item.display])]);
    const row = el('li', 'rank-row', [
      el('span', 'rank-index', [String(i + 1).padStart(2, '0')]),
      el('div', 'rank-copy', [legend, el('div', 'rank-line', [fill]), el('small', '', [item.label])]),
    ]);
    list.append(row);
  });
  return list;
}

interface Leaf {
  cover: Cover;
  content: HTMLElement[];
  scroll: number;
  inner: number;
  previous: Element | null;
}
export function reader(root: HTMLElement, year: number) {
  const panel = el('dialog', 'reader');
  const viewport = el('div', 'reader-scroll');
  const body = el('article', 'reader-body');
  const title = el('h2');
  const art = el('canvas', 'cover-art');
  art.setAttribute('aria-hidden', 'true');
  const section = el('span');
  const byline = el('div', 'book-heading', [icon('star'), section]);
  const metric = el('strong');
  const unit = el('span');
  const hero = el('header', 'reader-cover', [
    art,
    el('div', 'book-copy', [byline, title, el('div', 'book-figure', [metric, unit])]),
  ]);
  const heading = el('span', 'reader-position');
  const spacer = el('i', 'reader-grip');
  const stack: Leaf[] = [];
  title.id = 'reader-heading';
  panel.setAttribute('aria-labelledby', title.id);
  const close = iconButton('close', '关闭详情', () => panel.close());
  const back = iconButton('back', '返回上一层', () => previous());
  const bar = el('div', 'book-bar', [back, spacer, heading, close]);
  viewport.append(hero, body);
  panel.append(viewport, bar);
  const redraw = () => {
    if (panel.open && stack.length) illustrate(art, stack[stack.length - 1].cover);
  };
  const observer = new ResizeObserver(redraw);
  observer.observe(art);
  function stick() {
    panel.classList.toggle('scrolled', viewport.scrollTop > 5);
    bar.classList.toggle('solid', viewport.scrollTop > hero.offsetHeight - 46);
  }
  function draw() {
    const leaf = stack[stack.length - 1];
    const { cover, content } = leaf;
    panel.dataset.motif = cover.motif;
    const project = ['town', 'gate', 'lights', 'market', 'stars', 'orbit'].includes(cover.motif);
    section.textContent = `${year}   /   ${project ? '项目手记' : cover.motif === 'chart' || cover.motif === 'print' ? '年度总结报告' : '我的手记'}`;
    title.textContent = cover.title;
    heading.textContent = cover.title;
    metric.textContent = cover.value;
    unit.textContent = cover.unit;
    metric.classList.toggle('condensed', cover.value.length > 7);
    back.hidden = stack.length === 1;
    panel.classList.toggle('nested', !back.hidden);
    body.replaceChildren(...content);
    if (!panel.open) panel.showModal();
    viewport.scrollTop = leaf.scroll;
    body.scrollTop = leaf.inner;
    stick();
    redraw();
    if (leaf.previous instanceof HTMLElement && leaf.previous.isConnected) leaf.previous.focus({ preventScroll: true });
    else close.focus({ preventScroll: true });
  }
  function previous() {
    if (stack.length < 2) return;
    stack.pop();
    draw();
  }
  viewport.addEventListener('scroll', stick, { passive: true });
  panel.addEventListener('cancel', (e) => {
    if (stack.length > 1) {
      e.preventDefault();
      previous();
    }
  });
  panel.addEventListener('close', () => {
    if (!panel.open) {
      stack.length = 0;
      body.replaceChildren();
    }
  });
  panel.addEventListener('click', (e) => {
    if (e.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) panel.close();
  });
  let startY = 0;
  spacer.addEventListener('pointerdown', (e) => {
    startY = e.clientY;
    spacer.setPointerCapture(e.pointerId);
  });
  spacer.addEventListener('pointermove', (e) => {
    if (spacer.hasPointerCapture(e.pointerId)) panel.style.translate = `0 ${Math.max(0, e.clientY - startY)}px`;
  });
  spacer.addEventListener('pointerup', (e) => {
    if (spacer.hasPointerCapture(e.pointerId) && e.clientY - startY > 72) panel.close();
    panel.style.translate = '';
  });
  spacer.addEventListener('lostpointercapture', () => (panel.style.translate = ''));
  root.append(panel);
  function reveal(item: HTMLElement) {
    // 弹层刚打开时顶部插画和字体尚在布局。用每次布局完成后的坐标定位当前站，滚动只发生在手记内部。
    const position = new ResizeObserver(() => {
      if (!panel.open || !item.isConnected) return;
      const sideBySide = getComputedStyle(viewport).display === 'grid';
      const target = sideBySide ? body : viewport;
      const rect = item.getBoundingClientRect();
      const bounds = target.getBoundingClientRect();
      const cover = sideBySide ? 0 : bar.offsetHeight;
      const offset = rect.top - bounds.top;
      if (offset < cover + 10 || offset + rect.height > target.clientHeight - 16) {
        const center = (target.clientHeight + cover - rect.height) * 0.5;
        target.scrollTop += offset - center;
      }
    });
    position.observe(body);
    position.observe(viewport);
    panel.addEventListener('close', () => position.disconnect(), { once: true });
  }
  function top() {
    body.scrollTop = 0;
    viewport.scrollTop = 0;
  }
  return {
    panel,
    reveal,
    top,
    show(cover: Cover, ...content: HTMLElement[]) {
      if (!panel.open) stack.length = 0;
      if (stack.length) {
        const current = stack[stack.length - 1];
        current.scroll = viewport.scrollTop;
        current.inner = body.scrollTop;
        current.previous = document.activeElement;
      }
      // 从关联页再点回上一章时恢复原来的筛选和滚动位置，防止两章互相无限压栈。
      const prior = stack.findIndex((page) => page.cover.motif === cover.motif);
      if (prior >= 0) stack.length = prior + 1;
      else stack.push({ cover, content, scroll: 0, inner: 0, previous: null });
      bridge.haptic('tap');
      draw();
    },
  };
}
export type Reader = ReturnType<typeof reader>;
