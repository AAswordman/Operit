import { createRandom } from '../sketch/random.ts';
import { TAU } from '../world/path.ts';

export type Motif =
  | 'town'
  | 'gate'
  | 'lights'
  | 'market'
  | 'stars'
  | 'orbit'
  | 'letter'
  | 'stream'
  | 'planets'
  | 'hills'
  | 'dial'
  | 'echo'
  | 'tools'
  | 'sand'
  | 'tree'
  | 'link'
  | 'meeting'
  | 'chart'
  | 'craft'
  | 'print';
export type Cover = { motif: Motif; title: string; value: string; unit: string; series: readonly number[] };

// 一幅只属于当前章节的版画。用量、月份或关联数直接决定主图中的比例与位置。
export function illustrate(canvas: HTMLCanvasElement, cover: Cover) {
  const { motif, series } = cover;
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  const ratio = Math.min(window.devicePixelRatio * 1.36, 2.5);
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('手记插图需要 Canvas 2D');
  const c = context;
  c.scale(canvas.width / w, canvas.height / h);
  const rand = createRandom(cover.title.length * 173 + cover.title.charCodeAt(0));
  const tall = h > w * 0.95;
  const sun = ['gate', 'lights', 'market', 'letter', 'sand', 'hills', 'print'].includes(motif);
  const space = ['stars', 'orbit', 'planets', 'echo', 'stream', 'link', 'tree', 'dial'].includes(motif);
  const horizon = h * (motif === 'tree' ? 0.87 : space ? 0.93 : sun ? 0.79 : 0.81);
  const centerX = w * (tall ? 0.48 : 0.756);
  const radius = Math.min(w * (tall ? 0.394 : 0.219), h * (tall ? 0.221 : 0.41));
  // 封面横幅与桌面竖幅共用水线，让树根、石桥和建筑都落在岸上。
  const coast = ['tree', 'town', 'gate', 'market', 'hills'].includes(motif);
  const centerY = coast ? horizon - radius * (motif === 'tree' ? 0.78 : 0.55) : h * (tall ? 0.658 : 0.564);
  const bg = c.createLinearGradient(0, 0, w * 0.07, h);
  bg.addColorStop(0, space ? '#050e24' : '#081c31');
  bg.addColorStop(0.68, space ? '#122d50' : '#124052');
  bg.addColorStop(1, space ? '#275064' : '#3c767e');
  c.fillStyle = bg;
  c.fillRect(0, 0, w, h);
  const glow = (x: number, y: number, r: number, first: string, end: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, first);
    g.addColorStop(1, end);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  };
  const stroke = (ink: string, weight = 1) => {
    c.strokeStyle = ink;
    c.lineWidth = weight;
    c.stroke();
  };
  function disc(x: number, y: number, r: number, ink: string, filled = true, weight = 1) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    if (filled) {
      c.fillStyle = ink;
      c.fill();
    } else stroke(ink, weight);
  }
  const path = (d: string, fill: string, edge: string, width = 1) => {
    const shape = new Path2D(d);
    c.fillStyle = fill;
    c.fill(shape);
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.stroke(shape);
  };
  const line = (x: number, y: number, X: number, Y: number, ink: string, weight = 1) => {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    stroke(ink, weight);
  };
  const star = (x: number, y: number, r: number, tint = '#ffdea1') => {
    c.fillStyle = tint;
    c.beginPath();
    c.moveTo(x, y - r);
    for (const [a, b] of [
      [0.76, 0],
      [0, 1],
      [-0.76, 0],
      [0, -1],
    ])
      c.quadraticCurveTo(x, y, x + r * a, y + r * b);
    c.fill();
  };
  const brass = '#ffd58b',
    gin = '#ffedc4',
    jade = '#85e1dc',
    deep = '#081e34';
  const high = Math.max(1, ...series);
  glow(centerX, horizon, radius * 1.84, sun ? '#ff9e63ed' : space ? '#5674c798' : '#90f6df8f', '#ffb38300');
  c.lineCap = 'round';
  for (let i = 0; i < Math.min(425, w * h * 0.0019); i++) {
    const x = w * rand(),
      y = h * rand(),
      d = rand() ** 3;
    if (i % 22 === 0) star(x, y, 1.6 + 2.1 * d, '#f9e0adaf');
    else disc(x, y, 0.31 + d * 0.74, '#ffefcba8');
  }
  function layer(y: number, i: number, ink: string) {
    const ridge = new Path2D();
    ridge.moveTo(0, h);
    for (let k = 0; k <= 164; k++) {
      const t = k / 164;
      const s =
        Math.sin(t * 14 + i * 6.1) * 0.29 + Math.sin(t * 33 + i * 2.1) * 0.11 + Math.cos(t * 73 - i * 0.91) * 0.065;
      const a = motif === 'hills' && series.length ? series[Math.floor(t * (series.length - 1))] / high : 0.31;
      ridge.lineTo(w * t, y - radius * (s + 0.14 * rand() + 0.42 * a) * (0.44 + 0.18 * i));
    }
    ridge.lineTo(w, h);
    ridge.closePath();
    c.fillStyle = ink;
    c.fill(ridge);
    c.save();
    c.clip(ridge);
    for (let j = 0; j < 16; j++) {
      c.strokeStyle = j === 0 ? '#ffe2a199' : '#bcf1e31c';
      c.lineWidth = j === 0 ? 1.28 : 0.5;
      c.stroke(ridge);
      c.translate(0, 3.12);
    }
    c.restore();
  }
  const scaled = (fn: () => void) => {
    c.save();
    c.translate(centerX, centerY);
    c.scale(radius / 96, radius / 96);
    fn();
    c.restore();
  };
  const rays = (r: number, n: number, ink: string) => {
    for (let i = 0; i < n; i++) {
      const a = (TAU * i) / n,
        dr = i % 6 === 0 ? 8 : i % 3 === 0 ? 5 : 2.5;
      line(
        Math.cos(a) * r,
        Math.sin(a) * r,
        Math.cos(a) * (r + dr),
        Math.sin(a) * (r + dr),
        ink,
        i % 6 === 0 ? 1.2 : 0.6,
      );
    }
  };
  scaled(() => {
    if (['tools', 'dial', 'chart', 'planets', 'sand', 'link'].includes(motif)) {
      for (const r of [83, 91, 115]) disc(0, 0, r, '#ffdc8b55', false, 0.7);
      rays(92, 96, '#ffe3a366');
    }
    if (!space && motif !== 'tools' && motif !== 'sand' && motif !== 'chart') {
      const solar = c.createLinearGradient(0, -54, 0, 38);
      solar.addColorStop(0, '#fff1bb');
      solar.addColorStop(0.73, '#f1a761');
      solar.addColorStop(1, '#d86e46');
      c.fillStyle = solar;
      c.beginPath();
      c.arc(0, -9, 51, 0, TAU);
      c.fill();
      for (let k = 0; k < 27; k++) {
        const x = rand() * 218 - 130,
          y = rand() * 82 - 47;
        line(x, y, x + rand() * 49, y, '#fff4c070', 0.6 + rand() * 0.87);
      }
    }
  });
  if (!space || motif === 'tree')
    for (let i = 0; i < 3; i++) layer(horizon + radius * (i * 0.186 - 0.21), i, ['#547181', '#21496a', '#102f47'][i]);
  if (!space || motif === 'tree') {
    const water = c.createLinearGradient(0, horizon, 0, h);
    water.addColorStop(0, '#4a807f');
    water.addColorStop(1, '#0b243c');
    c.fillStyle = water;
    c.fillRect(0, horizon, w, h - horizon);
    for (let k = 0; k < 190; k++) {
      const x = rand() * w,
        y = horizon + rand() * (h - horizon);
      line(
        x,
        y,
        x + 1 + rand() * 26,
        y,
        Math.abs(x - centerX) < radius * rand() * 0.79 ? '#ffdf90a6' : '#7bc4d542',
        0.45 + rand() * 0.8,
      );
    }
  }
  scaled(() => {
    const roof = (x: number, y: number, width: number) => {
      const r = width * 0.5;
      c.beginPath();
      c.moveTo(x - r, y - 3);
      c.quadraticCurveTo(x - r * 0.7, y + 1, x, y - width * 0.32);
      c.quadraticCurveTo(x + r * 0.7, y + 1, x + r, y - 3);
      c.quadraticCurveTo(x, y + 3, x - r, y - 3);
      c.fillStyle = '#102c38';
      c.fill();
      stroke(brass, 0.86);
    };
    if (motif === 'town') {
      const values = series.slice(0, 12);
      values.forEach((n, i) => {
        const ww = 17,
          x = (i - (values.length - 1) * 0.5) * ww;
        const end = 52 + Math.sin(i * 1.74) * 7;
        const floors = 1 + Math.round((6 * n) / high);
        const width = ww * 0.86;
        for (let f = 0; f < floors; f++) {
          const y = end - 12 * f;
          c.fillStyle = '#092538';
          c.fillRect(x - width * 0.52, y - 13, width * 1.04, 14);
          for (let j = 0; j < 3; j++) {
            c.fillStyle = rand() > 0.25 ? brass : '#e9945496';
            c.fillRect(x + width * (j * 0.29 - 0.369), y - 9, width * 0.149, 6);
          }
          roof(x, y - 12, width * 1.39);
        }
        line(x, end - floors * 12 - 6, x, end - floors * 12 - 16, gin, 0.89);
        if (n === high) star(x, end - floors * 12 - 16, 5);
      });
    } else if (motif === 'market') {
      // 每一种上架类型有一间摊位，棚顶的高低跟随新作数量。
      path('M-119 52H125L110 61H-112Z', deep, brass);
      for (const [i, v] of series.entries()) {
        const x = (i - (series.length - 1) * 0.5) * 45;
        const top = 12 - 49 * Math.sqrt(v / high);
        const cloth = ['#cc572d', '#25877b', '#4368a7', '#bc7340'][i % 4];
        c.fillStyle = deep;
        c.fillRect(x - 20, top + 9, 40, 43 - top);
        for (let k = 0; k < 4; k++) {
          const sx = x - 15 + k * 10;
          line(sx, top + 14, sx, 50, '#9a6437', 2);
          c.fillStyle = k % 2 ? '#f0a95d' : '#fff0aa';
          c.fillRect(sx + 2, top + 17, 5, 15);
        }
        for (const sign of [-1, 1]) line(x + sign * 20, top + 12, x + sign * 20, 53, gin, 1.3);
        for (let k = -2; k < 3; k++) {
          const l = x + k * 8;
          const b = x + k * 10;
          path(`M${l - 4} ${top}h8L${b + 5} ${top + 13}q-5 6-10 0Z`, k % 2 === 0 ? cloth : gin, brass, 0.72);
        }
        for (let j = 0; j < 3; j++) {
          const xx = x - 14 + j * 14;
          c.fillStyle = cloth;
          c.fillRect(xx - 4, 39, 9, 11);
          disc(xx, 39, 4, brass);
          line(xx - 5, 43, xx + 4, 43, gin);
        }
      }
      c.beginPath();
      c.moveTo(-114, -61);
      c.quadraticCurveTo(0, -25, 116, -69);
      stroke(deep, 1.6);
      for (let i = 0; i < 12; i++) {
        const t = (i + 0.5) / 12,
          x = -114 + t * 230,
          y = -61 + 72 * t - 80 * t * t;
        line(x, y, x, y + 7, deep);
        disc(x, y + 9, 4.8, '#b7491d');
        disc(x, y + 9, 3.1, gin);
        glow(x, y + 10, 14, '#ffcd8396', '#ffbd6300');
      }
    } else if (motif === 'gate') {
      c.beginPath();
      c.moveTo(-113, 57);
      c.bezierCurveTo(-58, 43, -57, -7, 0, -9);
      c.bezierCurveTo(57, -7, 58, 43, 113, 57);
      c.lineTo(34, 61);
      c.arc(0, 61, 34, 0, -Math.PI, true);
      c.lineTo(-113, 57);
      c.fillStyle = deep;
      c.fill();
      stroke(brass, 1.8);
      series.forEach((_, i) => {
        const a = (Math.PI * (i + 0.5)) / series.length;
        const y = 53 - 62 * Math.pow(Math.sin(a), 1.82);
        line(91 * Math.cos(a), y, 91 * Math.cos(a), y - 14, brass);
        disc(91 * Math.cos(a), y - 15, 2.7, gin);
      });
      for (const x of [-1, 1]) {
        c.save();
        c.scale(x, 1);
        path('M9 -3C52 -3 54 44 106 55L85 54C52 42 43 9 8 7Z', '#144757', '#c47a49');
        for (let j = 0; j < 8; j++) line(23 + j * 8, 50, 26 + j * 8, 50, brass);
        c.restore();
      }
      for (let i = 0; i < 2; i++) {
        const width = i ? 14 : 20,
          y = -8 - i * 16;
        c.fillStyle = deep;
        c.fillRect(-width, y - 18, width * 2, 19);
        c.fillStyle = '#b65228';
        c.fillRect(-width + 2, y - 13, width * 2 - 4, 12);
        for (let x = -width + 5; x <= width - 4; x += 6) line(x, y - 11, x, y - 3, gin, 3.1);
        line(-width - 2, y - 1, width + 2, y - 1, '#5f321f', 2);
        roof(0, y - 15, width * 3.11);
      }
      line(0, -51, 0, -65, brass, 1.2);
      disc(0, -64, 2.7, gin);
      c.beginPath();
      c.arc(0, 61, 39, Math.PI, TAU);
      stroke('#a9794b', 2);
      for (let i = 0; i <= 16; i++) {
        const a = (Math.PI * i) / 16;
        line(Math.cos(a) * 34, 61 - Math.sin(a) * 34, Math.cos(a) * 39, 61 - Math.sin(a) * 39, brass, 0.74);
      }
    } else if (motif === 'lights') {
      series.forEach((_, i) => {
        const x = rand() * 200 - 96,
          y = rand() * 137 - 81;
        const r = i === 0 ? 13 : 2 + rand() ** 3 * 6;
        glow(x, y, r * 2.81, '#ffb548ea', '#f9993d00');
        c.save();
        c.translate(x, y);
        c.rotate(rand() * 0.46 - 0.23);
        c.fillStyle = '#f7a552';
        c.fillRect(-r, -r * 1.23, 2 * r, 2.46 * r);
        c.fillStyle = '#ffe59e';
        c.fillRect(-r * 0.6, -r * 0.82, r * 1.2, 1.67 * r);
        line(-r, r * 1.11, r, r * 1.11, '#9b3123', 1.4);
        c.restore();
      });
    } else if (motif === 'orbit') {
      disc(0, 0, 41, '#0b2848');
      disc(0, 0, 41, brass, false, 0.78);
      glow(0, 0, 44, '#ffcc8bc1', '#fad48700');
      star(0, 0, 22, gin);
      const n = series.length;
      for (const [i, v] of series.entries()) {
        const a = (i * TAU) / n - Math.PI / 2,
          dx = Math.cos(a),
          dy = Math.sin(a);
        const radius = 47 + 41 * Math.sqrt(v / high);
        if (v) line(dx * 47, dy * 47, dx * radius, dy * radius, v === high ? gin : brass, 1.07);
        if (v === high) star(dx * radius, dy * radius, 6, gin);
        else if (v) disc(dx * radius, dy * radius, 0.9, jade);
      }
    } else if (motif === 'stars') {
      c.rotate(-0.42);
      c.scale(1, 0.74);
      const total = series.reduce((a, b) => a + b, 0);
      let n = 0;
      for (const [i, v] of series.entries()) {
        const steps = total ? Math.round((v / total) * 1800) : 0;
        for (let j = 0; j < steps; j++) {
          const r = Math.sqrt(n++ / 1800) * 98;
          const a = r * 0.068 + ((j % 3) * TAU) / 3 + (rand() + rand() - 1) * 0.74;
          disc(Math.cos(a) * r, Math.sin(a) * r, 0.33 + rand() ** 2 * 1.54, i % 2 ? brass : jade);
        }
      }
      glow(0, 0, 33, '#ffdfaef5', '#ffce8000');
      star(0, 0, 14);
    } else if (motif === 'craft') {
      for (const [i, v] of series.entries()) {
        c.save();
        c.rotate(i ? 0.236 : -0.31);
        c.translate(i ? 25 : -22, i ? 8 : -6);
        const ink = i ? jade : brass;
        path('M-35 -58H35V58H-35Z', i ? '#104758' : '#532f2d', ink, 1.4);
        path('M-30 -53H30V53H-30Z', 'transparent', ink, 0.72);
        if (i) {
          path('M-16 -17 C18 -49 33 16 5 22S-35 22 -16 -17', 'transparent', ink, 2);
          for (const [x, y] of [
            [-16, -17],
            [5, 22],
            [20, -1],
          ])
            disc(x, y, 5, gin);
        } else {
          disc(0, -15, 12, ink);
          path('M-18 16Q0 -15 18 16Z', ink, gin);
        }
        line(-23, 38, 23, 38, '#f7eacc55', 3);
        if (v) line(-23, 38, -23 + (46 * v) / high, 38, gin, 3);
        c.restore();
      }
    } else if (motif === 'print') {
      c.rotate(0.13);
      path('M-52 -66H52V72H-52Z', '#f9e9c4', gin, 2);
      path('M-46 -60H46V45H-46Z', '#123c52', brass, 1.1);
      disc(0, -17, 26, '#ffd28a');
      disc(0, -17, 31, gin, false, 0.9);
      path('M-46 29L-16 7L-3 22L24 2L46 31V44H-46Z', '#277577', gin);
      line(-41, 55, 11, 55, deep, 1.8);
      line(-41, 60, -8, 60, deep, 1.15);
      disc(35, 57, 7, '#bf4e29');
      star(35, 57, 5, gin);
    } else if (motif === 'hills') {
      c.translate(0, 38);
      path('M-52 -2L-17 7L2 -41L22 5L52 -5L22 20L-21 20Z', '#e7874a', gin, 1.28);
      path('M-16 7L2 -41L4 11Z', gin, gin);
      path('M4 11L52 -5L22 20Z', brass, gin);
    } else if (motif === 'letter') {
      c.save();
      c.rotate(-0.22);
      path('M-64 -30H64V49H-64Z', '#e9c78a', gin);
      path('M-64 -30L0 14L64 -30', '#fff1ca', '#93674d');
      path('M-64 49L-8 9M64 49L8 9', 'transparent', '#a6663d');
      disc(0, 14, 11, '#ae422f');
      star(0, 14, 7);
      c.restore();
    } else if (motif === 'echo') {
      // 两道回声的宽度对应发出和回复的消息量。
      for (const [i, value] of series.entries()) {
        if (!value) continue;
        const y = i * 51 - 26;
        const x = i % 2 ? -26 : 25;
        const r = Math.sqrt(value / high) * 52 + 17;
        c.save();
        c.translate(x, y);
        c.scale(i % 2 ? -1 : 1, 1);
        const shade = i % 2 ? brass : jade;
        path(
          `M${-r} -15H${r - 14}a14 14 0 0 1 14 14v2q0 8 -8 11l6 9 -18 -6H${-r + 11}q-14 0 -14 -15Q${-r - 3} -13 ${-r} -15Z`,
          i % 2 ? '#e5874770' : '#167b847d',
          shade,
          1.23,
        );
        for (let j = -10; j <= 10; j++) {
          const h = (0.8 + 0.16 * Math.cos(j * 1.91)) * (10 - 0.89 * Math.abs(j));
          line(j * r * 0.077, -h, j * r * 0.077, h, gin, 1.48);
        }
        c.restore();
      }
    } else if (motif === 'stream') {
      const total = series.reduce((a, b) => a + b, 0);
      series.forEach((v, k) => {
        if (!v) return;
        const n = Math.ceil((v / total) * 53);
        for (let j = 0; j < n; j++) {
          const y = (k - 1) * 29 + j * 0.84;
          c.beginPath();
          c.moveTo(-137, y + 47);
          c.bezierCurveTo(-28, -128 + j * 2.58, 11, 93 - j * 2.11, 123, y - 82);
          stroke(['#86e9ffa6', '#78efcba4', '#ffc479e8'][k % 3], 0.93);
        }
      });
    } else if (motif === 'planets') {
      for (const [i, v] of series.entries()) {
        if (!v) continue;
        const r = Math.sqrt(v / high) * 43;
        const x = [-1, -54, 48][i],
          y = [3, -43, 48][i];
        const g = c.createRadialGradient(x - r * 0.44, y - r * 0.57, 0, x, y, r);
        g.addColorStop(0, gin);
        g.addColorStop(0.48, [jade, '#77b7ea', '#eaa770'][i]);
        g.addColorStop(1, deep);
        c.fillStyle = g;
        c.beginPath();
        c.arc(x, y, r, 0, TAU);
        c.fill();
        c.beginPath();
        c.ellipse(x, y, r * 1.55, r * 0.35, -0.37, 0, TAU);
        stroke(gin, 0.9);
      }
    } else if (motif === 'dial' || motif === 'chart' || motif === 'tools') {
      disc(0, 0, 73, deep);
      disc(0, 0, 73, brass, false, 2.7);
      rays(61, 72, brass);
      if (motif === 'dial')
        series.forEach((v, i) => {
          const a = (i / 24 - 0.25) * TAU;
          if (!v) return;
          const r = 28 + (28 * v) / high;
          line(26 * Math.cos(a), 26 * Math.sin(a), r * Math.cos(a), r * Math.sin(a), i < 6 || i > 17 ? jade : brass, 4);
        });
      else if (motif === 'tools') {
        const gear = (x: number, y: number, r: number, n: number) => {
          disc(x, y, r, '#134459');
          disc(x, y, r, brass, false, 6);
          for (let j = 0; j < n; j++) {
            const a = (j * TAU) / n;
            line(
              x + r * Math.cos(a),
              y + r * Math.sin(a),
              x + (r + 7) * Math.cos(a),
              y + (r + 7) * Math.sin(a),
              brass,
              4.5,
            );
            if (j % 3 === 0) line(x, y, x + r * Math.cos(a), y + r * Math.sin(a), gin, 1.46);
          }
          disc(x, y, r * 0.24, brass);
          disc(x, y, r * 0.12, deep);
        };
        gear(-13, 9, 33, 18);
        gear(32, -28, 17, 9);
      } else {
        for (let i = 0; i < 8; i++) {
          c.save();
          c.rotate((i * TAU) / 8);
          const len = i % 2 ? 37 : 55;
          path(`M-8 0L0 -${len}V0Z`, gin, brass);
          path(`M8 0L0 -${len}V0Z`, '#267b84', brass);
          c.restore();
        }
      }
      disc(0, 0, 8, brass);
      disc(0, 0, 5, deep);
      star(0, 0, 4);
    } else if (motif === 'sand') {
      c.rotate(0.19);
      for (const sign of [-1, 1]) {
        c.save();
        c.scale(1, sign);
        path('M-39 60Q-58 27 0 0Q58 27 39 60Z', '#8fe9ea29', gin, 1.52);
        line(-54, 65, 54, 65, brass, 8);
        line(51 * sign, 63, 51 * sign, -64, gin, 3);
        c.restore();
      }
      path('M-33 -37L0 1L33 -37Z', brass, brass);
      path('M-39 59L0 32L39 59Z', brass, gin);
      line(0, 0, 0, 32, gin, 1.04);
    } else if (motif === 'tree' || motif === 'link') {
      if (motif === 'tree') {
        path('M-21 74Q10 57 -12 10Q-23 -18 5 -53Q-20 -12 -3 12Q17 63 27 75Z', '#104259', '#95dbda', 1.26);
        for (let i = 0; i < 13; i++) line(0, 68, (rand() - 0.5) * 110, 75 + 5 * rand(), i % 2 ? jade : brass, 0.75);
        const n = series.length;
        for (const [k, v] of series.entries()) {
          const f = (k + 0.5) / n;
          const angle = k * 2.39996;
          const x =
            n === 1
              ? 0
              : n < 11
                ? (k % 2 ? -1 : 1) * Math.sin(f * Math.PI) * 61 + Math.sin(angle) * 11
                : Math.cos(angle) * Math.sqrt(1 - (2 * f - 1) ** 2) * 73;
          const y = n === 1 ? -48 : 26 - 104 * f;
          c.beginPath();
          c.moveTo(3 - 13 * f, 54 - 46 * f);
          c.bezierCurveTo(-19 + 17 * f, 28 - 57 * f, x, y + 29, x, y);
          stroke(
            n > 36 ? '#8fded266' : '#8fded2b3',
            Math.min(2, 0.56 + (1.35 * v) / high) * Math.min(1, 5 / Math.sqrt(n)),
          );
          for (let j = 0; j < Math.min(42, 320 / n); j++) {
            const a = rand() * TAU,
              rad = rand() ** 0.74 * 22;
            const px = x + rad * Math.cos(a),
              py = y + rad * Math.sin(a) * 0.7;
            disc(px, py, 0.42 + rand() * 1.68, j % 2 ? '#90e1c6ab' : '#86c9f8a8');
          }
          const s = Math.min(1.1, 3.6 / Math.sqrt(n));
          glow(x, y, 16 * s, '#ffe28baa', '#ffc35200');
          star(x, y, s * (4 + (6 * v) / high), gin);
        }
      } else {
        const r = 62;
        series.forEach((_, i) => {
          const a = (TAU * i) / series.length - 0.75;
          line(0, 0, r * Math.cos(a), r * Math.sin(a), brass, 1.4);
          star(r * Math.cos(a), r * Math.sin(a), Math.min(11, 114 / series.length), jade);
        });
        glow(0, 0, 48, '#ffb757ec', '#ffb45800');
        star(0, 0, 19, gin);
      }
    } else {
      for (const sign of [-1, 1]) {
        disc(sign * 24, 0, 54, sign > 0 ? jade : brass, false, 2.1);
        disc(sign * 24, 0, 59, '#fff0bb80', false, 0.8);
      }
      for (let i = 0; i < series.length; i++) {
        const a = (TAU * i) / series.length;
        const x = 24 + 54 * Math.cos(a),
          y = 54 * Math.sin(a);
        const d = 4 + 6 * Math.sqrt(series[i] / high);
        disc(x, y, d, '#184555');
        star(x, y, d, gin);
      }
      star(0, 0, 15);
    }
  });
  const fade = c.createLinearGradient(0, 0, tall ? 0 : w * 0.72, tall ? h * 0.59 : 0);
  fade.addColorStop(0, '#041323ee');
  fade.addColorStop(0.53, '#07192cbd');
  fade.addColorStop(1, '#07192c00');
  c.fillStyle = fade;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 0.072 * w * h; i++) {
    c.fillStyle = i % 2 ? '#feefe316' : '#0513291a';
    c.fillRect(rand() * w, rand() * h, 0.81, 0.81);
  }
}
