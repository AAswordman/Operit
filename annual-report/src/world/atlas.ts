import { CanvasTexture, LinearMipmapLinearFilter } from 'three';
import { createRandom } from '../sketch/random.ts';
import { glyphs } from './lettering.ts';
import { TAU } from './path.ts';

type Paint = CanvasRenderingContext2D;

export interface Imprint {
  name: string;
  verse: string;
  stats: { value: string; label: string }[];
  wave: number[];
  caption: string;
  notes: string[];
  footer: string;
}

export function paintedTexture(w: number, h: number, draw: (c: Paint) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('无法绘制手记纹理');
  draw(ctx);
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  return texture;
}

function ring(c: Paint, x: number, y: number, r: number, ink: string, weight: number) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.strokeStyle = ink;
  c.lineWidth = weight;
  c.stroke();
}

function star(c: Paint, x: number, y: number, size: number) {
  c.beginPath();
  c.moveTo(x, y - size);
  for (const [dx, dy] of [
    [0.72, 0],
    [0, 1],
    [-0.72, 0],
    [0, -1],
  ]) {
    c.quadraticCurveTo(x, y, x + dx * size, y + dy * size);
  }
  c.fill();
}

function pavilion(c: Paint, x: number, y: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  c.fillStyle = '#0a2235';
  c.fillRect(-25, -9, 50, 16);
  for (let tier = 0; tier < 3; tier++) {
    const w = 22 - 4 * tier;
    const y = -8 - 19 * tier;
    c.fillStyle = '#142538';
    c.fillRect(-w * 0.75, y - 12, w * 1.5, 13);
    c.fillStyle = '#ffbd55';
    for (let i = -2; i < 3; i++) c.fillRect(i * w * 0.26 - 1.13, y - 9, 2.4, 5.5);
    c.beginPath();
    c.moveTo(-w - 4, y - 17);
    c.quadraticCurveTo(-w * 0.66, y - 10, 0, y - 28);
    c.quadraticCurveTo(w * 0.67, y - 10, w + 4, y - 17);
    c.quadraticCurveTo(w * 0.19, y - 9, -w - 4, y - 17);
    c.fillStyle = '#121d2c';
    c.fill();
    c.strokeStyle = '#f8c36a';
    c.lineWidth = 1.3;
    c.stroke();
  }
  c.fillStyle = '#e9b267';
  c.fillRect(-1, -86, 2, 17);
  star(c, 0, -87, 4);
  c.restore();
}

function skyline(c: Paint, h: number, y: number, seed: number) {
  const rand = createRandom(seed);
  const sky = c.createLinearGradient(0, 0, 0, y);
  sky.addColorStop(0, '#071629');
  sky.addColorStop(0.45, '#102f46');
  sky.addColorStop(0.72, '#386b74');
  sky.addColorStop(0.95, '#fbad6f');
  sky.addColorStop(1, '#ffcc7c');
  c.fillStyle = sky;
  c.fillRect(0, 0, 720, y + 1);
  for (let i = 0; i < 520; i++) {
    const x = rand() * 720;
    const py = rand() * y;
    c.fillStyle = i % 4 === 0 ? '#ffd285' : '#e9f4da';
    c.globalAlpha = rand() * 0.83;
    if (i % 15 === 0 && (x < 96 || x > 624 || py > y * 0.5)) star(c, x, py, 4 + rand() * 8);
    else c.fillRect(x, py, 0.65 + rand() * 2.2, 1.6);
  }
  c.globalAlpha = 1;
  const sun = y - 99;
  const halo = c.createRadialGradient(360, sun, 30, 360, sun, 295);
  halo.addColorStop(0, '#fff096d4');
  halo.addColorStop(0.4, '#ffac534a');
  halo.addColorStop(1, '#ffa53900');
  c.fillStyle = halo;
  c.fillRect(0, sun - 300, 720, 600);
  for (const r of [108, 117, 173, 262, 272, 406]) ring(c, 360, sun, r, '#ffd8936a', 1.1);
  for (let i = 0; i < 145; i++) {
    const a = (i / 144) * TAU;
    const r = i % 6 === 0 ? 154 : 127;
    c.beginPath();
    c.moveTo(360 + 120 * Math.cos(a), sun + 120 * Math.sin(a));
    c.lineTo(360 + r * Math.cos(a), sun + r * Math.sin(a));
    c.strokeStyle = '#ffe3a76b';
    c.stroke();
  }
  const disk = c.createLinearGradient(0, sun - 95, 0, sun + 95);
  disk.addColorStop(0, '#fff2b9');
  disk.addColorStop(0.52, '#ffbd62');
  disk.addColorStop(1, '#fa7541');
  c.fillStyle = disk;
  c.beginPath();
  c.arc(360, sun, 97, 0, TAU);
  c.fill();
  for (let i = 0; i < 94; i++) {
    c.fillStyle = i % 5 === 0 ? '#ffeaba91' : '#ffddb545';
    c.fillRect(rand() * 720, y - 63 - rand() * 171, 12 + rand() * 152, 0.8 + rand() * 1.7);
  }

  const water = c.createLinearGradient(0, y, 0, h);
  water.addColorStop(0, '#ffc47c');
  water.addColorStop(0.12, '#437885');
  water.addColorStop(0.35, '#12465a');
  water.addColorStop(0.71, '#092438');
  water.addColorStop(1, '#07182a');
  c.fillStyle = water;
  c.fillRect(0, y, 720, h - y);
  const waterX = (t: number) => 360 + 125 * Math.sin(t * 9) * Math.sin(t * 4.58);
  for (let i = 0; i < 2450; i++) {
    const t = rand() ** 1.35;
    const x = rand() * 720;
    const l = 1 + rand() ** 3 * (14 + 68 * t);
    const hot = Math.abs(x - waterX(t)) < 12 + (52 + t * 168) * rand() ** 3;
    c.globalAlpha = (0.13 + rand() * 0.86) * (1 - t);
    c.fillStyle = hot ? '#ffdf8a' : '#c0edeb5c';
    c.fillRect(x, y + t * (h - y), l, hot ? 1 + rand() * 3 : 1);
  }
  c.globalAlpha = 1;
  const colors = ['#88625c', '#515367', '#2b5364', '#18485a', '#14394c', '#0c2b3d', '#071d30'];
  colors.forEach((fill, layer) => {
    const left = layer % 2 === 0;
    const width = 563 - layer * 63;
    const edge = y + (h - y) * (0.001 + layer ** 2 * 0.013);
    const rise = (115 + layer * 27) * (0.8 + rand() * 0.22);
    const crest = Array.from({ length: 131 }, (_, k) => {
      const t = k / 130;
      const rough = Math.sin(t * 13 + layer) * 0.19 + Math.sin(t * 32 - layer) * 0.061 + Math.cos(t * 71) * 0.03;
      return edge - (1 - t) ** 0.87 * rise * (1 + rough) - rand() * 4;
    });
    c.save();
    if (!left) {
      c.translate(720, 0);
      c.scale(-1, 1);
    }
    c.beginPath();
    c.moveTo(0, edge + (layer + 1) * 2.4);
    crest.forEach((py, k) => c.lineTo((width * k) / 130, py));
    c.lineTo(width, edge);
    // 沿山脚留出极细的透光水线，打断前景剪影底部过于平直的边。
    for (let i = 60; i >= 0; i--) {
      const x = (width * i) / 60;
      const bank = edge + (1 - i / 60) * (layer * 3.2 + Math.sin(i * 0.44 + layer) * 4 + Math.cos(i * 2.15) * 1.94);
      c.lineTo(x, bank);
    }
    c.closePath();
    c.fillStyle = fill;
    c.fill();
    c.save();
    c.clip();
    for (let j = 0; j < 40; j++) {
      c.beginPath();
      crest.forEach((py, k) => c.lineTo((width * k) / 130, py + j * (4.7 + 0.8 * Math.cos(k / 9)) + 2));
      c.strokeStyle = j === 0 ? '#ffd384df' : j % 5 === 0 ? '#f6cf8561' : '#8ab4b634';
      c.lineWidth = j === 0 ? 2.4 : 1;
      c.stroke();
    }
    c.restore();
    for (let j = 0; j < 53; j++) {
      const f = rand();
      c.fillStyle = j % 7 === 0 ? '#ffca7754' : '#87bace36';
      c.fillRect(
        f * width,
        edge + (1 - f) * layer * 3.32 + rand() ** 1.27 * (9 + 4 * layer),
        2 + rand() ** 2 * 24,
        1 + rand() * 0.8,
      );
    }
    if (layer > 1) {
      for (let k = 0; k < 120; k++) {
        const x = (k / 130) * width;
        const length = Math.pow(rand(), 2) * (1 - k / 130) * layer ** 2 * 2.25 + 3;
        c.fillStyle = layer > 4 ? '#071b2d' : '#173447';
        for (let b = 1; b <= 5; b++) {
          const spread = length * b * 0.049;
          const dy = crest[k] - length * (1 - b / 5);
          c.beginPath();
          c.moveTo(x - spread, dy);
          c.lineTo(x, dy - length * 0.38);
          c.lineTo(x + spread, dy);
          c.closePath();
          c.fill();
        }
      }
    }
    if (layer === 3 || layer === 4) {
      const k = layer === 3 ? 54 : 72;
      pavilion(c, (width * k) / 130, crest[k] + 3, layer === 3 ? 0.61 : 0.39);
    }
    c.restore();
  });
  c.fillStyle = '#fff2ac';
  for (const t of [0.05, 0.18, 0.39, 0.55]) star(c, waterX(t), y + (h - y) * t, 6 + t * 18);
}

function title(c: Paint, y: number) {
  c.save();
  c.translate(91, y);
  c.scale(1.28, 1.28);
  const gold = c.createLinearGradient(0, 0, 0, 100);
  gold.addColorStop(0, '#fffbd9');
  gold.addColorStop(0.6, '#ffe3a8');
  gold.addColorStop(1, '#ffbd68');
  c.fillStyle = gold;
  glyphs.forEach((lines, i) => {
    c.save();
    c.translate(i * 108, i % 2 === 0 ? 3 : -3);
    c.transform(1, 0, -0.06, 1, 4, 0);
    for (const line of lines) c.fill(new Path2D(line), 'evenodd');
    c.restore();
  });
  c.restore();
}

function letterpress(c: Paint, h: number, year: number, print: Imprint | null) {
  const words = (text: string, y: number, size: number, fill: string, x = 360, width = 626) => {
    c.font = `500 ${size}px "Palatino Linotype", "Songti SC", "Noto Serif CJK SC", "Microsoft YaHei", serif`;
    c.fillStyle = fill;
    c.fillText(text, x, y, width);
  };
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffe2a7';
  c.fillRect(104, h * 0.092, 78, 1);
  c.fillRect(538, h * 0.092, 78, 1);
  words(`O P E R I T     /     ${year}`, h * 0.092, 29, '#ffdf9a');
  if (print === null) {
    title(c, h * 0.203 - 62);
    words('年  度  报  告', h * 0.315, 28, '#ffefc7');
    words('把 这 一 年   ·   折 成 一 只 纸 船', h * 0.912, 25, '#fff1cd');
  } else {
    words(print.name, h * 0.168, 64, '#fff0c8');
    words(print.verse, h * 0.234, 26, '#fff1de');
    const apron = c.createLinearGradient(0, h * 0.48, 0, h * 0.83);
    apron.addColorStop(0, '#051c2e00');
    apron.addColorStop(0.53, '#051728e6');
    apron.addColorStop(1, '#051728');
    c.fillStyle = apron;
    c.fillRect(0, h * 0.48, 720, h * 0.52);
    const max = Math.max(...print.wave);
    if (max > 0) {
      print.wave.forEach((v, i) => {
        if (v === 0) return;
        const x = 74 + ((i + 0.5) * 572) / print.wave.length;
        const height = 54 * Math.sqrt(v / max);
        c.fillStyle = v === max ? '#ffe395' : '#85dada';
        c.fillRect(x, h * 0.62 - height * 0.65, Math.min(9, 468 / print.wave.length), height);
      });
    }
    words(print.caption, h * 0.662, 23, '#d3e4ed');
    print.stats.forEach(({ value, label }, i) => {
      const x = print.stats.length === 1 ? 360 : i % 2 === 0 ? 204 : 516;
      const y = h * (0.709 + Math.floor(i / 2) * 0.082);
      words(value, y, 51, '#ffda91', x, 294);
      words(label, y + 37, 25, '#fff0d6', x, 294);
    });
    if (print.notes.length) print.notes.forEach((text, i) => words(text, h * 0.858 + i * 24, 22, '#f4dcc0'));
    else {
      c.fillStyle = '#fed38a96';
      c.fillRect(165, h * 0.889, 149, 1);
      c.fillRect(406, h * 0.889, 149, 1);
      c.fillStyle = '#ffd689';
      star(c, 360, h * 0.889, 14);
    }
    words(print.footer, h * 0.947, 24, '#f5dbac');
  }
}

export function atlasTexture(aspect: number, year: number, print: Imprint | null) {
  const h = 720 / aspect;
  return paintedTexture(1040, Math.min(2130, Math.round(1040 / aspect)), (c) => {
    c.scale(c.canvas.width / 720, c.canvas.height / h);
    skyline(c, h, h * (print === null ? 0.594 : 0.46), year);
    letterpress(c, h, year, print);
    const rand = createRandom(year);
    for (let i = 0; i < 29000; i++) {
      c.fillStyle = i % 2 ? '#fff5bd13' : '#020a2717';
      c.fillRect(rand() * 720, rand() * h, 1.1, 1.4);
    }
    for (const inset of [3, 17, 24]) {
      c.strokeStyle = inset === 17 ? '#ac854b' : '#f5df995c';
      c.lineWidth = inset === 3 ? 4 : 1;
      c.strokeRect(inset, inset, 720 - 2 * inset, h - 2 * inset);
    }
    c.fillStyle = '#ffdfac';
    for (const x of [24, 696]) for (const y of [24, h - 24]) star(c, x, y, 18);
  });
}
