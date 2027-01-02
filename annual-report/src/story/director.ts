import { projection } from '../film/player.ts';
import { screenplay, passages } from '../film/score.ts';
import { bridge } from '../bridge.ts';
import { monthDay } from '../data/dates.ts';
import { pad2 } from '../data/format.ts';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { foilLogo } from '../sketch/logo.ts';
import { el, svgEl, svgRoot } from '../sketch/svg.ts';
import { band, clamp, END, phase } from '../world/path.ts';
import type { World } from '../world/world.ts';
import { woodcut } from './woodcut.ts';
import { observatory } from './observatory.ts';
import { ending } from './ending.ts';
import { connectFlow, type FrameInfo } from './flow.ts';
import { count, type Observations } from './numbers.ts';
import { reader, button, note } from './reading.ts';
import { memoryNavigator, privateScript, projectScript, type Cue } from './script.ts';

function verse(cue: Cue) {
  const stat = el('strong', 'main-number', [cue.headline]);
  if (cue.headline.length > 8) stat.classList.add('long');
  const line = el('h2', '', [stat, el('span', 'unit', [cue.unit])]);
  const copy = el('p', 'story-copy', [cue.copy]);
  const tag = el('div', 'overline', [cue.tag]);
  const node = el('div', `verse ${cue.site}`, [tag, line, copy]);
  node.dataset.cue = cue.id;
  if (cue.more !== undefined) node.append(button(cue.more[0], cue.more[1], 'read-more'));
  node.hidden = true;
  return { node, stat, tag, copy, cue };
}

function compass() {
  const svg = svgRoot(28, 28, 'compass');
  svg.append(
    svgEl('circle', { cx: 14, cy: 14, r: 11, stroke: 'currentColor', fill: 'none', 'stroke-width': 1.2 }),
    svgEl('path', { d: 'M14 0V5M14 23V28M0 14H5M23 14H28', fill: 'none', stroke: 'currentColor' }),
    svgEl('path', { d: 'M20 7L16 16L8 21L12 12Z', fill: 'currentColor' }),
  );
  return svg;
}

/** 同一镜头内的旁白、景物标注和可选查阅。没有页面级的手势门槛。 */
export function director(
  root: HTMLElement,
  scroller: HTMLElement,
  spacer: HTMLElement,
  stage: HTMLElement,
  world: World,
  p: ProjectReport,
  records: Observations,
) {
  const book = reader(root, p.year);
  const cues = projectScript(book, p, records);
  const ink = el('div', 'story-ink');
  const layers = cues.map(verse);
  ink.append(...layers.map((item) => item.node));
  const brand = el('div', 'wordmark', [foilLogo(), el('b', '', ['Operit']), el('span', '', [String(p.year)])]);
  const summary = el('h1', 'spoken', [`Operit ${p.year} 年度总结报告`]);
  const sample = el('span', 'sample', ['个人数据示例']);
  if (import.meta.env.DEV) brand.append(sample);
  const route = button('', () => openRoute(), 'route');
  route.append(compass(), el('span', '', ['航线']));
  const close = button('', () => bridge.close(), 'close');
  close.setAttribute('aria-label', '关闭年度总结报告');
  const bar = el('div', 'mast', [brand, route, close]);
  const index = el('span', 'index');
  const measure = el('div', 'measure');
  const progress = el('div', 'journey-progress', [measure, index]);
  const help = el('div', 'loading-note');
  const marks = el('div', 'marks');
  const marksPool = Array.from({ length: 5 }, () => el('div', 'marker-pin'));
  marks.append(...marksPool);
  const readout = el('span');
  const month = el('input');
  month.type = 'range';
  month.min = '0';
  month.max = String(records.months.length);
  month.step = '1';
  month.value = '0';
  month.setAttribute('aria-label', '按月回看项目星标，最左侧为总览');
  const orbitText = el('span', 'orbit-text');
  const milestones = el('div', 'milestones');
  const orbitUI = el('div', 'orbit-nav', [
    milestones,
    el('div', 'orbit-scale', [el('span', '', ['总览']), month, readout]),
    orbitText,
  ]);
  orbitUI.dataset.control = '';
  let chosenMonth = 0;
  const setMonth = (v: number) => {
    featured = '';
    for (const btn of milestones.children) btn.setAttribute('aria-pressed', 'false');
    lastStarCount = -1;
    chosenMonth = v;
    month.value = String(v);
    month.style.setProperty('--period', (100 * v) / records.months.length + '%');
    world.stars.select(v === 0 ? null : records.months[v - 1]);
    flow.invalidate();
  };
  month.addEventListener('input', () => setMonth(month.valueAsNumber));
  const largest = records.peak;
  let featured = '';
  const moment = (name: string, end: number, start: number, caption: string) => {
    const b = button(
      name,
      () => {
        if (featured === caption) {
          setMonth(0);
          return;
        }
        chosenMonth = 0;
        month.value = '0';
        month.style.setProperty('--period', '0%');
        featured = caption;
        world.stars.select({ from: start, to: end, caption });
        sky.stat.textContent = count(end);
        readout.textContent = caption;
        orbitText.textContent = '再点一次，回到总览';
        for (const btn of milestones.children) btn.setAttribute('aria-pressed', String(btn === b));
        flow.invalidate();
      },
      'moment',
    );
    milestones.append(b);
  };
  if (largest.value > 0)
    moment(`一天 ${largest.value} 颗`, largest.total, largest.total - largest.value, monthDay(largest.date));
  if (records.milestone > p.stars.atStart) {
    const reached = records.history.find((item) => item.total >= records.milestone);
    if (reached)
      moment(`第 ${count(records.milestone)} 颗`, records.milestone, records.milestone - 1, monthDay(reached.date));
  }
  const flare = el('div', 'passage');
  const print = woodcut();
  stage.append(summary, flare, print.root, marks, ink, progress, orbitUI, help, bar);
  let badge = records.milestone > 0 ? `第 ${count(records.milestone)} 颗星` : '';
  const anchor = document.createElement('div');
  anchor.className = 'beacon';
  stage.append(anchor);
  let instruments: ReturnType<typeof observatory> | null = null;
  let memory: ReturnType<typeof memoryNavigator> | null = null;
  let finale: ((t: number) => void) | null = null;
  let projectionFrame: ReturnType<typeof projection> | null = null;
  let waiting = true;
  const itinerary = () => [...cues, ...(waiting ? [] : passages)].sort((a, b) => a.at - b.at);
  let routeStops = itinerary();
  let lastIndex = 0;
  let lastPosition = -1;
  let lastStarCount = -1;
  const site = cues.findIndex((c) => c.id === 'stars');
  const sky = layers[site];
  const nameTag = el('div', 'scene-name');
  progress.append(nameTag);
  function openRoute() {
    const items = el('nav', 'route-list');
    routeStops.forEach((cue, i) => {
      const row = button(
        '',
        () => {
          book.panel.close();
          flow.go(cue.at);
        },
        'stop',
      );
      const summary =
        'second' in cue
          ? cue.tag
          : cue.at === 0
            ? String(p.year)
            : cue.at === 18
              ? '海报'
              : cue.at === 8
                ? cue.tag.split('   /')[0]
                : `${cue.headline} ${cue.unit}`.trim();
      row.append(el('small', '', [pad2(i + 1)]), el('strong', '', [cue.name]), el('span', 'route-fact', [summary]));
      if (i === 0 || cue.at === 7) items.append(el('h3', 'route-group', [i === 0 ? '项目篇' : '我的这一年']));
      if (i === lastIndex) row.setAttribute('aria-current', 'location');
      items.append(row);
    });
    book.show(
      {
        motif: 'chart',
        title: '航线',
        value: pad2(lastIndex + 1),
        unit: `/  ${pad2(routeStops.length)}   ${routeStops[lastIndex].name}`,
        series: [],
      },
      items,
    );
    const active = items.querySelector<HTMLElement>('[aria-current]');
    if (active !== null) book.reveal(active);
  }
  const updatePins = (f: FrameInfo) => {
    const t = f.position;
    let shown = 0;
    const kind = t < 1.54 ? 'month' : t < 2.55 ? 'release' : 'author';
    const boxes: { x: number; y: number }[] = [];
    if (t > 0.83 && t < 3.81) {
      for (const item of world.landmarks) {
        if (item.kind !== kind) continue;
        const q = world.project(item.position);
        if (q.z < 0 || q.z > 1 || Math.abs(q.x) > 0.79) continue;
        const x = (q.x + 1) * 0.5 * f.width,
          y = (1 - q.y) * 0.5 * f.height;
        if (y < f.height * (kind === 'author' ? 0.15 : 0.41) || y > f.height * (kind === 'author' ? 0.61 : 0.87))
          continue;
        if (boxes.some((b) => Math.abs(b.x - x) < 148 && Math.abs(b.y - y) < 47)) continue;
        const label = marksPool[shown++];
        if (label.textContent !== item.name) label.textContent = item.name;
        label.hidden = false;
        label.style.transform = `translate3d(${clamp(x, 72, f.width - 72)}px,${y}px,0) translate(-50%,-100%)`;
        boxes.push({ x, y });
        if (shown === marksPool.length) break;
      }
    }
    for (let i = shown; i < marksPool.length; i++) marksPool[i].hidden = true;
  };
  const update = (frame: FrameInfo) => {
    const t = frame.position;
    const start = t < 0.62,
      end = t > 17.48;
    projectionFrame?.(frame);
    if (import.meta.env.DEV) sample.hidden = t < 6.65 || end;
    progress.hidden = start || end;
    measure.style.transform = `scaleY(${t / END})`;
    const flash = band(t, 6.18, 6.6, 6.63, 7.14);
    flare.style.opacity = String(flash * (frame.reduced ? 0.09 : 0.94));
    bar.classList.toggle('over-print', end);
    print.update(t, frame.time);
    stage.classList.toggle('on-silk', t > 6.69 && t < 7.61);
    let nearest = 0;
    for (let i = 1; i < routeStops.length; i++)
      if (Math.abs(t - routeStops[i].at) < Math.abs(t - routeStops[nearest].at)) nearest = i;
    for (let i = 0; i < layers.length; i++) {
      const { cue, node } = layers[i];
      const offset = t - cue.at;
      if (cue.at === 0 || cue.at === END) continue;
      // 停留阅读时只有镜头内物体运动，避免每帧重写未变化的文字图层。
      if (t === lastPosition) continue;
      const opacity = band(offset, -0.56, -0.245, 0.235, 0.55);
      if (!opacity) {
        if (!node.hidden) node.hidden = true;
        continue;
      }
      node.hidden = false;
      node.style.opacity = String(opacity);
      node.style.setProperty('--hit', opacity > 0.68 ? 'auto' : 'none');
      const locked = opacity <= 0.68;
      if (node.inert !== locked) node.inert = locked;
      const k = frame.reduced ? 0 : offset;
      const shift = (cue.site === 'east' ? 1 : -1) * k * k * 8;
      node.style.transform = `translate3d(${shift}vw,${-k * 10}vh,0) scale(${1 + 0.115 * k})`;
    }
    lastPosition = t;
    if (nearest !== lastIndex) {
      if (!frame.reduced && Math.abs(frame.speed) < 4) bridge.haptic('tick');
      lastIndex = nearest;
      nameTag.textContent = routeStops[nearest].name;
      index.textContent = pad2(nearest + 1);
    }
    updatePins(frame);
    instruments?.update(frame);
    if ((chosenMonth || featured) && (t < 4.5 || t > 5.66)) setMonth(0);
    orbitUI.hidden = t < 4.55 || t > 5.62;
    if (!orbitUI.hidden) {
      const visibility = band(t, 4.55, 4.81, 5.4, 5.62);
      orbitUI.style.opacity = String(visibility);
      orbitUI.inert = visibility < 0.5;
    }
    if (!orbitUI.hidden && !featured) {
      const day = records.at(t);
      const n = chosenMonth ? records.months[chosenMonth - 1].to : day.total;
      if (lastStarCount !== n) {
        sky.stat.textContent = count(n);
        lastStarCount = n;
      }
      const stamp = chosenMonth ? `${chosenMonth} 月` : monthDay(day.date);
      if (readout.textContent !== stamp) readout.textContent = stamp;
      const txt = chosenMonth ? records.months[chosenMonth - 1].caption : '左右滑动旋转星系 · 拖动刻度看月份';
      if (orbitText.textContent !== txt) orbitText.textContent = txt;
    }
    const growing = memory !== null && t > 15.45 && t < 16.55;
    if (memory !== null) {
      memory.field.hidden = !growing;
      const visibility = band(t, 15.45, 15.72, 16.27, 16.55);
      memory.field.style.opacity = String(visibility);
      memory.field.inert = visibility < 0.5;
      memory.place(frame.width, frame.height, visibility);
    }
    const star = t > 5.19 && t < 6.48 ? world.stars.pin() : null;
    const pin = star === null ? null : world.project(star);
    anchor.hidden = pin === null || Math.abs(pin.x) > 0.95 || Math.abs(pin.y) > 0.94 || Math.abs(pin.z) > 1;
    if (pin !== null && !anchor.hidden) {
      const label = t > 5.52 ? badge : '';
      if (anchor.textContent !== label) anchor.textContent = label;
      anchor.classList.toggle('point-left', pin.x > 0.08);
      anchor.style.transform = `translate3d(${(pin.x + 1) * frame.width * 0.5}px,${(1 - pin.y) * frame.height * 0.5}px,0) translate(-50%,-50%)`;
    }
    help.hidden = !waiting || t < 6.41;
    if (finale !== null) finale(t);
  };
  const point = (x: number, y: number, f: FrameInfo) => {
    instruments?.point(x, y, f);
    if (memory === null || memory.field.hidden || world.personal === null || world.personal.tree === null) return;
    const pin = world.personal.tree.nearest(x, y, f.width, f.height);
    if (pin >= 0) {
      if (pin === memory.current) memory.read();
      else memory.select(pin);
    }
  };
  const flow = connectFlow(scroller, spacer, world, book.panel, { update, point });
  help.textContent = '正在本机整理你的手记…';
  function seek(id: string) {
    const positions = new Map<string, string>([
      ['token-ledger', 'tokens'],
      ['github', 'crossings'],
      ['chats', 'conversation'],
      ['creations', 'memory-sky'],
      ['interlude', 'meet'],
    ]);
    const target = routeStops.find((cue) => cue.id === id || cue.id === positions.get(id));
    if (!target) return false;
    flow.go(target.at, false);
    return true;
  }
  return {
    seek,
    pose(t: number) {
      flow.go(t, false);
    },
    wait() {
      help.textContent = '正在本机整理你的手记…';
    },
    fail(error: unknown, retry: () => void) {
      help.replaceChildren(
        note(error instanceof Error ? error.message : String(error)),
        button('重新读取本机数据', retry),
      );
      flow.invalidate();
    },
    add(user: UserReport) {
      world.add(user);
      if (user.github !== null) {
        const me = records.identity(user.github.login);
        if (me !== null) badge = `你 · 第 ${count(me.rank)} 颗星`;
      }
      lastPosition = -1;
      if (user.memoryMap.stars.length) {
        memory = memoryNavigator(book, world, user, flow.invalidate);
        memory.field.hidden = true;
        stage.append(memory.pins, memory.field);
      }
      const added = privateScript(book, p, records, user, world, memory);
      for (const cue of added) {
        const view = verse(cue);
        layers.push(view);
        cues.push(cue);
        ink.append(view.node);
      }
      instruments = observatory(stage, world, user, layers, flow.invalidate);
      projectionFrame = projection(stage, root, world, flow, screenplay(p, user, records));
      finale = ending(stage, p, user, world, flow, book);
      waiting = false;
      routeStops = itinerary();
      flow.extend(routeStops.map((cue) => cue.at));
    },
  };
}
