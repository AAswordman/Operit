import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { pad2 } from '../data/format.ts';
import { paintedTexture } from './atlas.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import { TAU, phase } from './path.ts';
import {
  brass,
  blued,
  burnt,
  enamel,
  engraved,
  gem,
  gilt,
  knurled,
  metalObject,
  polar,
  polished,
  Turning,
} from './metal.ts';

function hourType() {
  const map = paintedTexture(1024, 1024, (c) => {
    c.translate(512, 512);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 39px Georgia,serif';
    c.fillStyle = '#ffe3a5';
    for (let i = 0; i < 24; i += 3) {
      const a = (i * TAU) / 24;
      c.fillText(pad2(i), Math.sin(a) * 439, -Math.cos(a) * 439);
    }
  });
  const type = new Mesh(
    new PlaneGeometry(4.32, 4.32),
    new MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  );
  type.position.z = 0.086;
  return type;
}

function spindle(u: Uniforms) {
  const axis = new Turning();
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    const len = i % 2 === 0 ? 0.709 : 0.446;
    axis.patch(
      8,
      10,
      (s, t) => {
        const r = 0.107 + len * t;
        const w = 0.061 * (1 - t) ** 1.3;
        return [
          Math.cos(a) * r - w * Math.sin(a) * Math.cos(TAU * s),
          Math.sin(a) * r + w * Math.cos(a) * Math.cos(TAU * s),
          0.132 + 0.037 * (1 - t) * Math.sin(s * TAU),
        ];
      },
      i % 2 ? burnt : gilt,
      polished,
      true,
    );
  }
  axis.band(0.293, 0.207, 0.125, 0.035, brass, engraved);
  axis.bead(0.305, 0.12, 0.018, gilt, 64);
  axis.stud(0, 0, 0.127, 0.228, blued, enamel, 48);
  axis.bead(0.18, 0.223, 0.019, gilt, 64);
  axis.stud(0, 0, 0.209, 0.152, 0x097989, gem, 48);
  // 细长柳叶针高于时段的凸面，尖端落在环形刻度内，读数时不会盖住数字。
  axis.patch(
    12,
    24,
    (s, t) => {
      const w = 0.009 + 0.052 * (1 - t) ** 1.42 + 0.023 * Math.sin(t * Math.PI * 2) ** 2;
      return [w * Math.cos(s * TAU), 0.179 + t * 1.535, 0.203 + 0.033 * Math.sin(TAU * s)];
    },
    gilt,
    polished,
    true,
  );
  axis.tube(
    18,
    6,
    (t) => [0, 0.221 + t * 1.44, 0.234],
    (t) => 0.015 * (1 - t),
    0xb63d16,
    enamel,
  );
  axis.stud(0, 1.69, 0.218, 0.041, 0xff7831, gem, 14);
  return metalObject(axis, u);
}

export function clockDial(u: Uniforms, hours: number[], peak: number) {
  const dial = new Group();
  const casework = new Turning();
  const bright = new Dust();
  const max = Math.max(1, hours[peak]);
  casework.band(0.775, 2.094, -0.049, 0, 0x112537, enamel, 192);
  casework.band(2.094, 2.094, -0.127, 0.19, brass, knurled, 192);
  casework.band(2.094, 2.056, 0.063, 0.037, gilt);
  casework.band(2.056, 1.981, 0.1, -0.02, brass, engraved, 192);
  casework.band(1.989, 1.72, 0.056, 0, 0x152c42, enamel, 192);
  casework.band(0.776, 0.776, -0.163, 0.228, blued, knurled);
  casework.band(0.781, 0.89, 0.077, -0.028, 0x9a5224, engraved);
  for (const r of [0.78, 0.894, 1.731, 1.977, 2.051]) casework.bead(r, 0.078, r < 0.8 ? 0.027 : 0.012, gilt, 168);
  for (let i = 0; i < 192; i++) {
    const a = Math.PI / 2 - (i * TAU) / 192;
    const major = i % 8 === 0;
    const sector = i % 24;
    if (sector >= 2 && sector <= 22) {
      const length = major ? 0.152 : i % 4 === 0 ? 0.092 : 0.041;
      casework.patch(
        1,
        1,
        (s, t) => polar(a + (s - 0.5) * (major ? 0.014 : 0.0063), 1.958 - length * t, 0.061),
        major ? gilt : brass,
        polished,
      );
    }
    if (!major) continue;
    const hour = i / 8;
    const ratio = hours[hour] / max;
    const tint = hour === peak ? 0xff741b : hour > 5 && hour < 18 ? 0xffbf60 : 0x3bbfc3;
    const end = 0.951 + 0.689 * ratio;
    const at = (t: number, w: number, z: number): XYZ => {
      const r = 0.944 + t * (end - 0.944);
      return [r * Math.cos(a) - w * Math.sin(a), r * Math.sin(a) + w * Math.cos(a), z];
    };
    // 无消息的时段只刻空槽。每根亮条在同一起点向外延伸，长度与消息数成正比。
    casework.tube(
      1,
      6,
      (t) => polar(a, 0.944 + t * 0.724, -0.027),
      () => 0.014,
      0x3a5666,
      enamel,
    );
    if (hours[hour] === 0) continue;
    casework.patch(
      12,
      10,
      (s, t) => {
        const w = 0.073 * (0.84 + 0.16 * Math.sin(Math.PI * t)) * (1 - t * 0.42);
        return at(t, w * Math.cos(s * TAU), 0.03 + 0.054 * Math.sin(s * TAU));
      },
      tint,
      enamel,
      true,
    );
    const [x, y] = at(1, 0, 0);
    casework.stud(x, y, 0.047, 0.053, brass, polished, 12);
    casework.stud(x, y, 0.073, 0.039, tint, gem, 16);
    casework.tube(
      6,
      6,
      (t) => at(t, 0, 0.085),
      () => 0.008,
      gilt,
      polished,
    );
    bright.push(x, y, 0.112, tint, hour === peak ? 0.38 : 0.216, hour);
  }
  const pointer = spindle(u);
  pointer.rotation.z = (-peak * TAU) / 24;
  dial.add(metalObject(casework, u), hourType(), pointer, bright.build(u, 'alpha*=.86+.12*sin(seed+uTime);'));
  dial.position.set(0, 33.19, -172.3);
  return {
    dial,
    pointer,
    open(t: number) {
      pointer.scale.setScalar(1 - phase(t, 12.32, 12.51));
      pointer.visible = t < 12.51;
    },
  };
}
