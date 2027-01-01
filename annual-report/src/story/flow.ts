import { clamp, END, lerp } from '../world/path.ts';
import { pace } from './pace.ts';
import type { World } from '../world/world.ts';

export interface FrameInfo {
  time: number;
  position: number;
  speed: number;
  width: number;
  height: number;
  reduced: boolean;
}

export interface Direction {
  update(frame: FrameInfo): void;
  point(x: number, y: number, frame: FrameInfo): void;
}

/** 滚动条是真正的时间轴。原生触屏和滚轮保留惯性，拖拽只补充桌面鼠标与横向观察。 */
export function connectFlow(
  scroller: HTMLElement,
  distance: HTMLElement,
  world: World,
  panel: HTMLDialogElement,
  direction: Direction,
) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const info: FrameInfo = { time: 0, position: 0, speed: 0, width: 0, height: 0, reduced: reduce.matches };
  let unit = 1;
  let timeline = pace([]);
  let anchors = [0, 1, 2, 3, 4, 5, 6];
  let limit = 6.67;
  let raf = 0;
  let dirty = true;
  let suspended = false;
  let last = 0;
  let x = 0,
    y = 0,
    aimX = 0,
    aimY = 0;
  let trip: { from: number; to: number; start: number; duration: number } | null = null;
  const draw = () => {
    world.render(info.position, info.time, 0, x, y, info.reduced);
    direction.update(info);
  };
  const resize = () => {
    const w = scroller.clientWidth,
      h = scroller.clientHeight;
    if (!w || !h) return;
    const offset = scroller.scrollTop / unit;
    unit = Math.min(930, Math.max(h * 0.96, 470));
    const changed = w !== info.width || h !== info.height;
    info.width = w;
    info.height = h;
    distance.style.height = `${Math.round(unit * timeline.at(limit))}px`;
    scroller.scrollTop = Math.round(offset * unit);
    if (changed) world.resize(w, h);
    dirty = true;
  };
  const cancel = () => {
    trip = null;
  };
  const tick = (now: number) => {
    raf = 0;
    if (suspended || document.hidden || !scroller.isConnected) return;
    // 查阅详情期间保留背景这一帧。尺寸改变后重绘一次，避免让倒影和粒子一直占用 GPU。
    if (panel.open) {
      cancel();
      if (dirty) draw();
      dirty = false;
      return;
    }
    const elapsed = last === 0 ? 16 : now - last;
    // 运动时至多每屏幕刷新一次，画面停稳时限制到约 24 帧。减少动态效果时只响应输入。
    if (elapsed < 15 || (!dirty && elapsed < 39 && !trip && Math.abs(info.speed) < 0.035)) {
      wake();
      return;
    }
    last = now;
    const dt = Math.min(0.062, elapsed / 1000);
    if (trip !== null) {
      const k = clamp((now - trip.start) / trip.duration, 0, 1);
      scroller.scrollTop = unit * lerp(trip.from, trip.to, k * k * (3 - 2 * k));
      if (k >= 1) trip = null;
    }
    const target = scroller.scrollTop >= distance.offsetHeight - 1 ? limit : timeline.find(scroller.scrollTop / unit);
    const before = info.position;
    const blend = info.reduced ? 1 : 1 - Math.exp(-dt * 16);
    info.position = timeline.find(lerp(timeline.at(before), timeline.at(target), blend));
    if (Math.abs(target - info.position) < 0.0009) info.position = target;
    info.speed = dt > 0 ? clamp((info.position - before) / dt, -8, 8) : 0;
    const sway = info.reduced ? 1 : 1 - Math.exp(-dt * 5);
    x = lerp(x, info.reduced ? 0 : aimX, sway);
    y = lerp(y, info.reduced ? 0 : aimY, sway);
    if (!info.reduced) info.time += dt;
    world.render(info.position, info.time, dt, x, y, info.reduced);
    direction.update(info);
    dirty = false;
    if (!info.reduced || trip !== null) wake();
  };
  function wake() {
    if (!raf && !document.hidden && !suspended) raf = requestAnimationFrame(tick);
  }
  function invalidate() {
    dirty = true;
    wake();
  }
  function go(position: number, animate = true) {
    const to = timeline.at(clamp(position, 0, limit));
    if (info.reduced || !animate) {
      trip = null;
      scroller.scrollTop = unit * to;
      info.position = timeline.find(to);
    } else {
      const from = scroller.scrollTop / unit;
      trip = { from, to, start: performance.now(), duration: Math.min(4800, 460 + 440 * Math.abs(to - from)) };
    }
    invalidate();
  }
  const observer = new ResizeObserver(() => {
    resize();
    invalidate();
  });
  observer.observe(scroller);
  panel.addEventListener('close', () => {
    last = 0;
    invalidate();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      cancel();
    } else {
      last = 0;
      invalidate();
    }
  });
  window.addEventListener('pageshow', () => {
    last = 0;
    invalidate();
  });
  reduce.addEventListener('change', () => {
    info.reduced = reduce.matches;
    invalidate();
  });
  scroller.addEventListener('scroll', invalidate, { passive: true });
  scroller.addEventListener('wheel', cancel, { passive: true });
  let origin: {
    id: number;
    x: number;
    y: number;
    prevX: number;
    prevY: number;
    scroll: number;
    axis: 'x' | 'y' | 'pending';
  } | null = null;
  let spin = 0;
  scroller.addEventListener('pointerdown', (e) => {
    cancel();
    if (suspended || !e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) return;
    if (e.target.closest('button, input, a, dialog, summary, [data-control]') !== null) return;
    origin = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      prevX: e.clientX,
      prevY: e.clientY,
      scroll: scroller.scrollTop,
      axis: 'pending',
    };
    scroller.setPointerCapture(e.pointerId);
  });
  scroller.addEventListener('pointermove', (e) => {
    if (!e.isPrimary || suspended) return;
    aimX = clamp((e.clientX / info.width) * 2 - 1, -1, 1);
    aimY = clamp((e.clientY / info.height) * 2 - 1, -1, 1);
    if (!origin || origin.id !== e.pointerId) return;
    const dx = e.clientX - origin.x,
      dy = e.clientY - origin.y;
    if (origin.axis === 'pending' && Math.hypot(dx, dy) > 6) origin.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (origin.axis === 'y' && e.pointerType === 'mouse') scroller.scrollTop = origin.scroll - dy;
    if (origin.axis === 'x') {
      const ax = ((e.clientX - origin.prevX) / info.width) * 4;
      if (info.position > 4.3 && info.position < 6.3) {
        spin += ax;
        world.stars.turn(spin);
      }
      if (info.position > 15.43 && info.position < 16.63) world.personal?.tree?.drag(ax);
    }
    origin.prevX = e.clientX;
    origin.prevY = e.clientY;
    invalidate();
  });
  function finish(e: PointerEvent) {
    if (origin === null || e.pointerId !== origin.id) return;
    if (origin.axis === 'pending' && e.type === 'pointerup') direction.point(e.clientX, e.clientY, info);
    origin = null;
    world.personal?.tree?.endDrag();
    aimX = aimY = 0;
    invalidate();
  }
  scroller.addEventListener('pointerup', finish);
  scroller.addEventListener('lostpointercapture', finish);
  scroller.addEventListener('pointercancel', finish);
  scroller.addEventListener('pointerleave', () => {
    aimX = aimY = 0;
  });
  window.addEventListener('keydown', (e) => {
    if (suspended || panel.open || e.defaultPrevented) return;
    if (e.target instanceof Element && e.target.closest('input,textarea,summary,button,select')) return;
    if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(limit);
    else if ([' ', 'ArrowDown', 'PageDown'].includes(e.key)) {
      const next = anchors.find((at) => at > info.position + 0.08);
      if (next !== undefined) go(next);
    } else if (['ArrowUp', 'PageUp'].includes(e.key)) {
      const prev = anchors
        .slice()
        .reverse()
        .find((at) => at < info.position - 0.08);
      if (prev !== undefined) go(prev);
    } else return;
    e.preventDefault();
  });
  resize();
  invalidate();
  return {
    go,
    invalidate,
    extend(stops: number[]) {
      limit = END;
      anchors = stops;
      timeline = pace(anchors);
      resize();
      invalidate();
    },
    resume() {
      scroller.classList.remove('copying');
      suspended = false;
      last = 0;
      invalidate();
    },
    beginFilm(){
      suspended=true;cancel();cancelAnimationFrame(raf);raf=0;origin=null;
      scroller.classList.add('watching');
    },
    endFilm(position:number){
      scroller.classList.remove('watching');
      suspended=false;last=0;x=y=aimX=aimY=0;
      go(position,false);
    },
    freezeEnd() {
      cancel();
      suspended = true;
      scroller.classList.add('copying');
      scroller.scrollTop = unit * timeline.at(END);
      info.position = END;
      draw();
    },
  };
}

export type Flow = ReturnType<typeof connectFlow>;
