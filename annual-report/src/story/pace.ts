import { arrivals, cameraAt } from '../film/score.ts';
import { clamp, END, lerp, phase } from '../world/path.ts';

// 路线中的每一个坐标都能到达；没有该项记录时缩短行驶距离，避免长段空场。
// 前六段固定，异步装入个人数据不会改变正在阅读的位置。
const STEPS = 64;
export function pace(anchors: number[]) {
  const spans = arrivals.map((range) => range.map(cameraAt));
  const length = new Float64Array(STEPS * END + 1);
  for (let i = 1; i < length.length; i++) {
    const t = (i - 0.5) / STEPS;
    let density = 1;
    if (t >= 7.5) {
      density = 0.084;
      for (const at of anchors) {
        const hold = at === 16 || at === 9 ? 1.29 : 1.04;
        density = Math.max(density, hold * (1 - phase(Math.abs(at - t), 0.32, 0.63)));
      }
    }
    // 在回信和人物镜头留出实际滚动距离。项目段与个人数据到达的先后无关。
    for (const [a, b, c, d] of spans) {
      const weight = phase(t, a, b) * (1 - phase(t, c, d));
      density += weight * (a > 17 ? 5.2 : 3.65);
    }
    length[i] = length[i - 1] + density / STEPS;
  }
  const at = (t: number) => {
    const index = clamp(t, 0, END) * STEPS;
    const lower = Math.floor(index);
    return lerp(length[lower], length[Math.min(lower + 1, END * STEPS)], index - lower);
  };
  const find = (distance: number) => {
    let lo = 0,
      hi = length.length - 1;
    while (hi - lo > 1) {
      const middle = (lo + hi) >> 1;
      if (length[middle] < distance) lo = middle;
      else hi = middle;
    }
    const span = (distance - length[lo]) / (length[hi] - length[lo]);
    return (lo + clamp(span, 0, 1)) / STEPS;
  };
  return { at, find };
}
