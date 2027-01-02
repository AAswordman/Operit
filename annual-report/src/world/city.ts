import { Vector3, type Scene } from 'three';
import { releasesIn } from '../data/dates.ts';
import { daysBetween, localDate } from '../data/format.ts';
import type { ProjectReport } from '../data/types.ts';
import { createRandom } from '../sketch/random.ts';
import { color, type Uniforms, type XYZ } from './parts.ts';
import { phase, river, TAU } from './path.ts';
import { Waterfront, stone, wood, gold, copper, quay } from './waterfront.ts';

export interface Landmark {
  name: string;
  position: Vector3;
  kind: 'release' | 'author' | 'month';
}

export function city(scene: Scene, u: Uniforms, project: ProjectReport) {
  const town = new Waterfront();
  const { skin, lines, glow } = town;
  const rng = createRandom(project.year * 31);
  const landmarks: Landmark[] = [];
  const roof = [0x1d4954, 0x253c50, 0x26555e, 0x224054, 0x284b52];
  const plaster = [0x735044, 0x79604d, 0x606271, 0x854a37, 0x61515a];
  const max = Math.max(1, ...project.commits.byMonth);
  project.commits.byMonth.forEach((n, i) => {
    const d = 3.5 + i * 3.57,
      side = i % 2 ? -1 : 1;
    const h = 1.24 + (n / max) * 6.1,
      x = river(d) + side * 3.49;
    town.house(
      { x, d, width: 1.68, length: 2.43, base: 0.28, height: h, roof: roof[i % 5], wall: plaster[i % 5], side },
      n,
      'calendar',
    );
    town.house(
      {
        x: river(d) - side * 3.75,
        d: d + 0.2,
        width: 1.63,
        length: 2.1,
        base: 0.27,
        height: 1.21 + h * 0.32,
        roof: roof[(i + 3) % 5],
        wall: 0x516477,
        side: -side,
      },
      0,
      'lane',
    );
    if (n > 0) landmarks.push({ name: `${i + 1} 月 · ${n} 次`, position: new Vector3(x, h + 1.21, -d), kind: 'month' });
  });

  // 沿坡错层。相邻排的房屋有各自的街巷和檐口高度，保留远处的山脊轮廓。
  for (const side of [-1, 1]) {
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < 20; i++) {
        const d = 2.1 + i * 2.44 + row * 1.18 + rng() * 0.39;
        const x = river(d) + side * (5.99 + row * 2.35 + rng() * 0.36);
        town.house(
          {
            x,
            d,
            width: 1.3 + rng() * 0.67,
            length: 1.49 + rng() * 0.51,
            base: 0.21,
            height: 1.65 + row * 1.35 + rng() ** 1.4 * 4.05,
            roof: roof[(row + i) % 5],
            wall: 0x496274,
            side,
          },
          0,
          'lane',
        );
      }
    }
    // 石岸、压顶石与沿河步道共享同一条弧线，缆绳两端锚定在桩头。
    const edge = (d: number, y: number, x: number): XYZ => [river(d) + side * x, y, -d];
    const bank = (a: number, b: number, y: number, h: number, tint: number, mat: number) => {
      skin.patch(288, 1, (s, t) => edge(s * quay.length, y + h * t, a + (b - a) * t), tint, mat);
    };
    bank(2.14, 2.14, -0.076, 0.35, 0x536073, stone);
    bank(quay.start, quay.start, 0.22, 0.076, 0x9a8072, stone);
    bank(quay.start, quay.end, 0.296, 0, 0x5b4743, stone);
    bank(2.1, 2.1, 0.17, 0.023, 0x9a683d, gold);
    const postCount = quay.posts,
      span = quay.length / postCount;
    for (let i = 0; i <= postCount; i++) {
      const d = i * span;
      const [x, , z] = edge(d, 0.294, quay.post);
      town.post(x, 0.291, z, 0.53, 0.047);
      skin.turn(x, z, 8, 3, (t) => [0.088 - 0.032 * t * t, 0.285 + 0.149 * t], 0x72605c, stone);
      if (i % quay.cadence === 1) town.lamp([x, 0.963, z], 0.089, 0xff6b21, false);
      if (i === postCount) continue;
      for (const h of [0.77, 0.59]) {
        skin.tube(
          7,
          5,
          (t) => edge(d + t * span, h - 0.123 * 4 * t * (1 - t), quay.post),
          () => 0.012,
          0x9a6448,
          wood,
        );
      }
    }
  }

  const start = localDate(project.window.start);
  const yearDays = daysBetween(start, { year: project.year + 1, month: 1, day: 1 });
  releasesIn(project, project.window).forEach((release, i) => {
    const d = 12 + (daysBetween(start, release.date) / yearDays) * 38;
    const x = river(d);
    const crown = 5.55 + 0.058 * (d - 12);
    const arch = (s: number, offset = 0, z = 0): XYZ => {
      const a = s * Math.PI;
      return [x + (2.38 + offset) * Math.cos(a), 0.3 + (crown + offset) * Math.sin(a), z - d];
    };
    skin.tube(
      96,
      10,
      (t) => arch(t),
      () => 0.066,
      0xb87842,
      copper,
    );
    skin.tube(
      96,
      6,
      (t) => arch(t, -0.115),
      () => 0.017,
      0xe6b460,
      gold,
    );
    for (let j = 0; j < 48; j++) {
      const s = j / 48;
      lines.line(arch(s, -0.055), arch(s, j % 4 === 0 ? -0.23 : -0.106), color(0xffce76));
      if (j % 4 !== 0) continue;
      const [px, py, pz] = arch(s, -0.121);
      skin.turn(px, pz, 8, 4, (t) => [0.037 * Math.sin(t * Math.PI), py + 0.108 * (t - 0.5)], 0xffbd45, gold);
    }
    const [cx, cy, cz] = arch(0.5);
    const offset = 0.154;
    skin.tube(
      32,
      6,
      (t) => [cx + offset * Math.cos(t * TAU), cy + offset * Math.sin(t * TAU), cz + 0.064],
      () => 0.023,
      0xebaf58,
      gold,
    );
    const point = arch(i % 2 ? 0.067 : 0.933, -0.12, 0.041);
    glow.push(...point, 0xffc865, 0.88, i, 0.73);
    landmarks.push({ name: release.tag, kind: 'release', position: new Vector3(...point) });
  });
  project.contributors.logins.forEach((login, i) => {
    const d = 33.2 + rng() * 22;
    const x = river(d) + (i % 2 ? 1 : -1) * (0.68 + rng() * 3.62);
    const y = 4.15 + rng() * 6.63,
      r = 0.121 + rng() * 0.116;
    town.lamp([x, y, -d], r, i % 3 === 0 ? 0xff7625 : 0xff4018);
    landmarks.push({ name: `@${login}`, kind: 'author', position: new Vector3(x, y + r * 1.9, -d) });
  });
  const group = town.build(u);
  scene.add(group);
  return {
    landmarks,
    frame(t: number) {
      group.visible = t > 0.45 && t < 5.63;
      group.scale.y = Math.max(0.001, phase(t, 0.45, 1.02));
    },
  };
}
