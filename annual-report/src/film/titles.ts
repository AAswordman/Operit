import { band, clamp, phase, TAU } from '../world/path.ts';
import type { screenplay } from './score.ts';
import { interlude } from './score.ts';

export function titles(canvas: HTMLCanvasElement, story: ReturnType<typeof screenplay>) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法绘制电影字幕');
  const c = ctx;
  const serif = 'Georgia,"Noto Serif CJK SC","Songti SC",SimSun,serif';
  const sans = '"PingFang SC","Microsoft YaHei",system-ui,sans-serif';
  function rows(str: string, width: number) {
    const result: string[] = [];
    for (const part of str.split('\n')) {
      let current = '';
      for (const char of part) {
        if (current && c.measureText(current + char).width > width && !/[。，、！？：」]/.test(char)) {
          result.push(current);
          current = '';
        }
        current += char;
      }
      if (current) result.push(current);
    }
    return result;
  }
  function write(
    str: string,
    x: number,
    y: number,
    width: number,
    size: number,
    font: string,
    color: string,
    weight = 500,
  ) {
    c.font = `${weight} ${size}px ${font}`;
    c.fillStyle = color;
    const lines = rows(str, width);
    for (const [i, line] of lines.entries()) c.fillText(line, x, y + i * size * 1.47, width + size * 0.38);
    return Math.max(0, lines.length - 1) * size * 1.47;
  }
  return (s: number, w: number, h: number, playing: boolean, px: number) => {
    const wide = w / h > 1.1;
    const act = interlude(s);
    const W = Math.round(w * px),
      H = Math.round(h * px);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    c.setTransform(px, 0, 0, px, 0, 0);
    c.clearRect(0, 0, w, h);
    const f = clamp(Math.min(w / 382, h / 792), 0.846, 1.43);
    const card = story.cards.find(([a, b]) => s >= a && s <= b);
    const line = story.captions.find(([a, b]) => s >= a && s <= b);
    const shade = c.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, 'rgba(1,9,25,.88)');
    shade.addColorStop(0.19, 'rgba(2,12,28,.38)');
    shade.addColorStop(0.372, 'rgba(3,11,22,0)');
    shade.addColorStop(0.64, 'rgba(2,8,16,0)');
    shade.addColorStop(0.92, 'rgba(2,9,26,.82)');
    shade.addColorStop(1, 'rgba(4,9,22,.67)');
    if (s > 3 && s < 160) {
      c.globalAlpha = band(s, 3, 5, 158, 160);
      c.fillStyle = shade;
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
    }
    const sunrise = playing ? band(s, 65.48, 67.36, 71.28, 73.67) : 0;
    if (sunrise) {
      c.save();
      c.globalAlpha = sunrise;
      const dawn = c.createLinearGradient(0, 0, 0, h);
      dawn.addColorStop(0, '#0b1d37');
      dawn.addColorStop(0.53, '#f3b975');
      dawn.addColorStop(0.95, '#428487');
      c.fillStyle = dawn;
      c.fillRect(0, 0, w, h);
      c.save();
      c.translate(w * 0.59, h * (0.525 - 0.006 * (s - 67)));
      const r = Math.min(w, h) * 0.169;
      c.strokeStyle = '#ffdda571';
      for (let i = 0; i < 168; i++) {
        const a = (i * TAU) / 168 + s * 0.014;
        const r1 = r + f * 10,
          r2 = r1 + (i % 7 === 0 ? 14 : 5) * f;
        c.beginPath();
        c.moveTo(r1 * Math.cos(a), r1 * Math.sin(a));
        c.lineTo(r2 * Math.cos(a), r2 * Math.sin(a));
        c.stroke();
      }
      for (const k of [1.06, 1.245]) {
        c.beginPath();
        c.arc(0, 0, r * k, 0, TAU);
        c.stroke();
      }
      c.restore();
      c.fillStyle = '#fff1bb';
      c.beginPath();
      c.arc(w * 0.59, h * (0.525 - 0.006 * (s - 67)), Math.min(w, h) * 0.169, 0, TAU);
      c.fill();
      for (let i = 0; i < 6; i++) {
        c.fillStyle = ['#d08c5e', '#986b5e', '#55596a', '#28556a', '#12334e', '#06172f'][i];
        c.beginPath();
        c.moveTo(0, h);
        for (let k = 0; k <= 270; k++) {
          const a = k / 270;
          const t = a * 7 + i * 9.18 + (s - 66) * 0.022 * (i + 1);
          c.lineTo(
            a * w,
            h *
              (0.573 +
                i * 0.067 +
                Math.cos(t) * 0.052 +
                Math.cos(t * 2.13) * 0.018 +
                Math.sin(t * 6.3) * 0.008 +
                Math.sin(t * 25) * 0.002),
          );
        }
        c.lineTo(w, h);
        c.fill();
        c.save();
        c.clip();
        c.strokeStyle = '#fff5c31e';
        c.lineWidth = 0.72;
        for (let m = 0; m < 9; m++) {
          c.stroke();
          c.translate(0, 3.5 * f);
        }
        c.restore();
      }
      for (let i = 0; i < 7; i++) {
        const x = w * (i * 0.097 + 0.08 + 0.054 * (s - 68)),
          y = h * (0.39 + 0.06 * Math.cos(i * 4.9));
        const wing = 4 * f * Math.sin(s * 4 - i * 1.6);
        c.strokeStyle = '#3e3237';
        c.lineWidth = 1.6 * f;
        c.beginPath();
        c.moveTo(x - 9 * f, y + wing);
        c.quadraticCurveTo(x - 3 * f, y - 3 * f, x, y);
        c.quadraticCurveTo(x + 3 * f, y - 3 * f, x + 9 * f, y + wing);
        c.stroke();
      }
      c.restore();
    }
    const page = story.blanks.find(([a, b]) => s >= a - 0.44 && s <= b + 0.5);
    if (page && playing) {
      const [a, b, name] = page;
      c.save();
      c.globalAlpha = band(s, a - 0.44, a + 0.28, b - 0.3, b + 0.5);
      const k = (s - a) / (b - a);
      const radius = Math.min(w * 0.38, h * 0.236);
      c.translate(w * (wide ? 0.678 : 0.5), h * 0.51);
      const halo = c.createRadialGradient(0, 0, 0, 0, 0, radius * 1.54);
      halo.addColorStop(0, '#9ac9be88');
      halo.addColorStop(0.7, '#2348775b');
      halo.addColorStop(1, '#1d3a5500');
      c.fillStyle = halo;
      c.fillRect(-2 * radius, -2 * radius, radius * 4, radius * 4);
      c.scale(radius / 100, radius / 100);
      c.rotate((k - 0.5) * 0.34);
      for (let j = 0; j < 120; j++) {
        c.save();
        c.rotate((j * TAU) / 120);
        c.strokeStyle = j % 10 === 0 ? '#ffda95' : '#a8c4c94a';
        c.lineWidth = 0.72;
        c.beginPath();
        c.moveTo(0, 92);
        c.lineTo(0, j % 10 === 0 ? 99 : 95);
        c.stroke();
        c.restore();
      }
      c.translate(0, Math.sin(s) * 3);
      const paper = c.createLinearGradient(-70, -46, 70, 46);
      paper.addColorStop(0, '#fff4ce');
      paper.addColorStop(1, '#e5ad6a');
      c.fillStyle = paper;
      c.fillRect(-67, -43, 134, 86);
      c.strokeStyle = '#b07c42';
      c.lineWidth = 0.65;
      for (let j = 0; j < 4; j++) c.strokeRect(-63 + j, -39 + j, 126 - 2 * j, 78 - 2 * j);
      c.font = 'italic 12px Georgia';
      c.fillStyle = '#8e5d3c';
      c.fillText('Operit', -54, -15);
      for (let j = 0; j < 4; j++) c.fillRect(-54, -5 + 9 * j, 74 - j * 4, 0.7);
      c.save();
      c.translate(39, -15);
      c.rotate(-0.16);
      c.fillStyle = '#a94935';
      c.fillRect(-13, -15, 26, 30);
      c.fillStyle = '#fff1ce';
      c.font = '9px Georgia';
      c.textAlign = 'center';
      c.fillText(String(story.year), 0, 8);
      c.beginPath();
      c.moveTo(0, -13);
      c.lineTo(2, -6);
      c.lineTo(8, -4);
      c.lineTo(1, -2);
      c.lineTo(0, 1);
      c.lineTo(-2, -2);
      c.lineTo(-8, -4);
      c.lineTo(-2, -6);
      c.fill();
      c.restore();
      c.font = '9px ' + serif;
      c.fillStyle = '#76512c';
      c.fillText(name, 10, 34, 46);
      c.restore();
    }
    c.save();
    c.textBaseline = 'middle';
    c.shadowColor = 'rgba(0,8,24,.8)';
    c.shadowBlur = px * 9;
    if (card) {
      const [start, end, tag, main, copy] = card;
      const k = phase(s, start, start + 0.58);
      c.globalAlpha = k * (1 - phase(s, end - 0.54, end));
      const center = !wide;
      c.textAlign = center ? 'center' : 'left';
      const x = center ? w * 0.5 : w * 0.066;
      const y = (wide ? h * 0.346 : Math.max(h * 0.115, playing ? 44 : 79)) + (1 - k) * 15;
      const width = center ? w * 0.86 : w * 0.373;
      if (wide) {
        const v = c.createLinearGradient(0, 0, w * 0.56, 0);
        v.addColorStop(0, '#041323b5');
        v.addColorStop(1, '#05132900');
        c.fillStyle = v;
        c.fillRect(0, 0, w * 0.57, h);
      }
      write(tag, x, y, width, 12.5 * f, sans, '#ffda99', 650);
      const fontSize = clamp((width / Math.max(1, Array.from(main).length)) * 1.08, 21 * f, 34 * f);
      const base = y + 39 * f;
      const extent = write(main, x, base, width, fontSize, serif, '#fff7da', 600);
      if (copy) write(copy, x, base + extent + 36 * f, width, 14 * f, sans, '#f6ecdd');
      if (!wide && act >= 0) {
        c.shadowBlur = 0;
        c.fillStyle = '#f5d591aa';
        c.fillRect(x - 12 * f, y - 19 * f, 24 * f, 1);
      }
    }
    if (line) {
      const [start, end, words] = line;
      c.textAlign = 'center';
      c.globalAlpha = band(s, start, start + 0.17, end - 0.19, end);
      const sz = clamp(17.7 * f, 14.5, 24),
        width = Math.min(w * 0.846, 740);
      c.font = `560 ${sz}px ${sans}`;
      const count = rows(words, width).length;
      const y = h - (wide ? Math.min(h * 0.207, 86) : Math.max(104, h * 0.146)) - (count - 1) * sz * 0.91;
      c.shadowBlur = 7 * px;
      write(words, w * 0.5, y, width, sz, sans, '#fff6db', 560);
    }
    c.restore();
  };
}
