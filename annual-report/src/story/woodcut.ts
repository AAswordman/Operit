import { createRandom } from '../sketch/random.ts';
import { el, svgEl, svgRoot } from '../sketch/svg.ts';
import { band, phase, TAU } from '../world/path.ts';

function craneWing(front: boolean) {
  const root = svgEl('g');
  const cover = svgEl('path', { fill: front ? '#f8e9c0' : '#eac180', stroke: '#253946', 'stroke-width': 1.1 });
  const primary = svgEl('path', { fill: front ? '#102c3c' : '#37525b' });
  const quill = svgEl('path', { fill: 'none', stroke: front ? '#ac804a' : '#79553b', 'stroke-width': 0.84 });
  root.append(cover, primary, quill);
  return {
    root,
    move(beat: number) {
      // 肩、腕、飞羽分别沿有相位差的弧线投影，在换向时保留翅尖的惯性和宽度。
      const wing = Math.sin(beat),
        wrist = Math.sin(beat - 0.39),
        tip = Math.sin(beat - 0.72);
      const y = front ? 70 : 66;
      const top = y - 10 - 32 * wing;
      const x = front ? 86 : 104;
      const fold = front ? 1 : -1;
      const reach = (front ? 61 : 87) + fold * 8 * Math.cos(beat);
      const elbow = y - 13 - 39 * wrist;
      const far = y - 9 - 52 * tip;
      cover.setAttribute(
        'd',
        `M119 ${y + 3} Q121 ${top + 12} ${x} ${top} Q${reach + 18} ${elbow - 9} ${reach - 4} ${elbow} L${reach - 13} ${far + 9} Q${x - 3} ${top + 26} 89 ${y + 6} Q105 ${y + 12} 119 ${y + 3}Z`,
      );
      let feathers = '',
        veins = '';
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const xx = reach - 7 + 24 * t;
        const yy = elbow + 9 * t + (top - elbow) * t;
        const px = reach - 36 + 22 * t - 5 * Math.sin(t * Math.PI);
        const py = far + 9 * t + 6 * Math.sin(t * Math.PI);
        feathers += `M${xx + 6} ${yy} Q${px + 14} ${py + 1} ${px} ${py} Q${xx - 17} ${yy - 3} ${xx} ${yy - 4}Z`;
        veins += `M${xx + 10} ${yy + 1} Q${xx + 23} ${top + 10 * t} ${103 + t * 9} ${y + 1}`;
      }
      primary.setAttribute('d', feathers);
      quill.setAttribute('d', veins);
    },
  };
}

function crane() {
  const bird = svgRoot(208, 142, 'paper-bird');
  const far = craneWing(false),
    near = craneWing(true);
  bird.append(
    far.root,
    svgEl('path', {
      d: 'M81 72Q68 74 23 72L6 71M81 75Q57 80 15 79L2 81',
      fill: 'none',
      stroke: '#263641',
      'stroke-width': 2.2,
    }),
    svgEl('path', { d: 'M96 62Q83 60 62 67L39 64Q52 76 82 78L109 76Z', fill: '#122d3a' }),
    svgEl('path', {
      d: 'M62 69Q83 57 106 63C138 70 146 44 161 44Q176 42 179 51C174 53 161 50 156 55C140 76 124 83 94 82Q78 78 62 69Z',
      fill: '#fff2cc',
      stroke: '#163245',
      'stroke-width': 1.4,
    }),
    svgEl('path', {
      d: 'M93 81C128 86 145 67 155 55Q160 48 172 51L181 48L173 54C153 49 154 64 135 75Q115 88 93 81Z',
      fill: '#173547',
    }),
    svgEl('path', { d: 'M156 45Q164 37 174 44L168 47Q161 44 156 45Z', fill: '#b93923' }),
    svgEl('path', { d: 'M174 46L206 47L174 51Z', fill: '#322d2e' }),
    svgEl('circle', { cx: 170, cy: 47, r: 1.73, fill: '#192f39' }),
    near.root,
  );
  return { bird, far, near };
}

/** 远山逐笔展开的二维木刻，鹤群承接星河里上一束金光。 */
export function woodcut() {
  const root = el('div', 'woodcut');
  const rand = createRandom(1698);
  const ridges = svgRoot(920, 420, 'woodcut-hills');
  ridges.setAttribute('preserveAspectRatio', 'none');
  const washes = ['#cbd2b3', '#a1b5a3', '#829e94', '#497d7a', '#235461', '#0c3448'];
  const hills = washes.map((wash, i) => {
    const group = svgEl('g');
    const h = (f: number) =>
      104 +
      i * 42 -
      (0.8 + 0.6 * Math.sin(i * 2.21)) * 68 * Math.pow(Math.abs(f * 2 - 1), 0.69) +
      Math.sin(16 * f + i * 2.56) * 32 +
      Math.sin(f * 32 + i * 2.1) * 12 +
      Math.cos(71 * f + i) * 4;
    const points = Array.from({ length: 241 }, (_, n) => [(920 * n) / 240, h(n / 240) + rand() * 2.25]);
    const ridge = 'M' + points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
    group.append(svgEl('path', { d: ridge + 'L920 500L0 500Z', fill: wash }));
    for (let j = 0; j < 21; j++)
      group.append(
        svgEl('path', {
          d: ridge,
          stroke: j === 0 ? '#f3d48f' : '#f7e1ac',
          fill: 'none',
          opacity: j === 0 ? 0.9 : 0.31,
          'stroke-width': j === 0 ? 1.7 : 0.7,
          transform: `translate(0 ${j * 4.55})`,
        }),
      );
    if (i > 2) {
      let d = '';
      for (const [x, y] of points) {
        const l = 2.4 + rand() ** 2 * 19;
        for (let k = 0; k < 3; k++) {
          const w = (0.103 + 0.061 * k) * l;
          const py = y - l * (1 - k * 0.31);
          d += `M${x.toFixed(1)} ${py.toFixed(1)}l${w} ${0.53 * l}q${-w} ${-0.16 * l} ${-2 * w} 0Z`;
        }
      }
      group.append(svgEl('path', { d, fill: wash }));
    }
    ridges.append(group);
    return group;
  });
  const sun = svgRoot(320, 320, 'woodcut-sun');
  sun.append(svgEl('circle', { cx: 160, cy: 160, r: 102, fill: '#cd593a' }));
  for (const radius of [114, 120, 149])
    sun.append(svgEl('circle', { cx: 160, cy: 160, r: radius, stroke: '#b67e47', 'stroke-width': 0.8, fill: 'none' }));
  const rays = svgEl('g');
  for (let i = 0; i < 96; i++) {
    const a = (TAU * i) / 96;
    const r = i % 4 === 0 ? 138 : 126;
    rays.append(
      svgEl('line', {
        x1: 160 + 120 * Math.cos(a),
        y1: 160 + 120 * Math.sin(a),
        x2: 160 + r * Math.cos(a),
        y2: 160 + r * Math.sin(a),
        stroke: '#ad6b36',
      }),
    );
  }
  sun.append(rays);
  const dust = svgRoot(600, 900, 'woodcut-dust');
  dust.setAttribute('preserveAspectRatio', 'none');
  for (let i = 0; i < 90; i++) {
    const x = rand() * 600,
      y = rand() * 840;
    dust.append(
      svgEl('path', {
        d: `M${x} ${y}h${rand() * 71}`,
        stroke: '#a85a28',
        'stroke-width': 0.4 + rand() * 0.8,
        opacity: rand() * 0.54,
      }),
    );
  }
  root.append(sun, dust, ridges);
  const flightOrder = [
    [0, 26.1],
    [-21, 16.4],
    [-33, 21.6],
    [-45, 13.8],
    [17, 11.8],
    [-6, 11.2],
  ];
  const birds = flightOrder.map(([dx, altitude], index) => {
    const model = crane();
    root.append(model.bird);
    return { ...model, dx, altitude, scale: index === 0 ? 1 : 0.18 + 0.048 * index };
  });
  return {
    root,
    update(t: number, time: number) {
      root.hidden = t < 6.36 || t > 8.66;
      if (root.hidden) return;
      const appear = phase(t, 6.36, 6.96);
      const depart = phase(t, 7.35, 8.66);
      root.style.opacity = String(band(t, 6.36, 6.91, 7.25, 8.12));
      sun.style.transform = `translate(-50%,-50%) scale(${0.25 + appear * 0.75 + depart * 1.7})`;
      sun.style.opacity = String(1 - phase(t, 7.18, 7.98));
      rays.setAttribute('transform', `rotate(${t * 36 + time} 160 160)`);
      hills.forEach((g, i) => {
        g.setAttribute('transform', `translate(0 ${(1 - appear) * 360 + depart * (80 + 61 * i)})`);
      });
      birds.forEach(({ bird, near, far, dx, altitude, scale }, i) => {
        const u = phase(t, 6.32, 7.71);
        const x = -11 + 142 * u + dx;
        const y = altitude + Math.sin(i + u * 4) * 1.41;
        bird.style.transform = `translate3d(calc(${x}vw - 50%),calc(${y}vh - 50%),0) scale(${scale}) rotate(${-19 + u * 33}deg)`;
        const beat = u * 15.6 + time * 2.14 + 0.57 * i;
        far.move(beat + 0.49);
        near.move(beat - 0.13);
      });
    },
  };
}
