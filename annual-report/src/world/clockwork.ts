import { Group } from 'three';
import type { UserReport } from '../data/types.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import {
  Turning,
  metalObject,
  polar,
  brass,
  gilt,
  blued,
  burnt,
  polished,
  engraved,
  dark,
  enamel,
  gem,
  knurled,
} from './metal.ts';
import { band, lerp, phase, TAU } from './path.ts';

const driverTeeth = 36;
const pitch = 1.128 / driverTeeth;
const toothArc = [-0.5, -0.414, -0.359, -0.319, -0.155, -0.132, -0.106, 0, 0.106, 0.132, 0.155, 0.319, 0.359, 0.414];
const toothHeight = [-1.22, -1.22, -1.16, -0.97, 0.74, 0.88, 0.932, 0.932, 0.932, 0.88, 0.74, -0.97, -1.16, -1.22];

function wheel(u: Uniforms, teeth: number, metal: number, main: boolean) {
  const s = new Turning();
  const r = teeth * pitch,
    module = 2 * pitch;
  const hub = r * 0.24,
    bore = r * 0.697;
  const face = 0.071;
  const detail = teeth * toothArc.length;
  const outer = (k: number, bevel: number, z: number): XYZ => {
    const point = Math.round(k * detail);
    const j = point % toothArc.length;
    const a = Math.floor(point / toothArc.length);
    const slope = toothArc[j];
    const roll = 1 - 0.54 * bevel * phase(Math.abs(slope), 0, 0.17) * (1 - phase(Math.abs(slope), 0.28, 0.43));
    return polar(((a + slope * roll) * TAU) / teeth, r + module * (toothHeight[j] - bevel), z);
  };
  // 两面齿顶都倒圆角，内孔留出贯通的轮辐窗口。背面在镜头越过机芯时仍然闭合。
  s.patch(detail, 1, (a, t) => outer(a, 0, (2 * t - 1) * (face - 0.014)), metal, polished, true);
  for (const side of [-1, 1]) {
    const z = face * side;
    s.patch(
      detail,
      3,
      (a, t) =>
        outer(a, 0.186 * (1 - Math.cos(t * Math.PI * 0.5)), side * (face - 0.014 + 0.014 * Math.sin(t * Math.PI * 0.5))),
      gilt,
      polished,
      true,
    );
    s.patch(
      detail,
      1,
      (a, t) => {
        const [x, y] = outer(a, 0.186, z);
        const scale = lerp(1, bore / Math.hypot(x, y), t);
        return [x * scale, y * scale, z];
      },
      metal,
      polished,
      true,
    );
  }
  s.band(bore, bore, -face, face * 2, burnt);
  const track = r - 0.1;
  s.band(bore, track, face + 0.002, 0, main ? 0xb97639 : metal, engraved);
  s.bead(track, face + 0.002, 0.013, gilt);
  s.bead(bore + 0.017, face + 0.002, 0.018, gilt);
  if (main) {
    s.band(0.866, 0.927, 0.075, 0.002, blued, enamel);
    s.bead(0.86, 0.079, 0.009, brass);
    s.bead(0.933, 0.079, 0.009, brass);
    for (let i = 0; i < 72; i++) {
      const a = (i * TAU) / 72,
        major = i % 6 === 0;
      s.patch(
        1,
        1,
        (v, t) => polar(a + (v - 0.5) * (major ? 0.018 : 0.008), 0.917 - (major ? 0.045 : 0.023) * t, 0.08),
        gilt,
        polished,
      );
    }
  }

  const spokes = main ? 7 : 5;
  const rounded = (v: number) => Math.sign(v) * Math.abs(v) ** 0.52;
  for (let k = 0; k < spokes; k++) {
    const angle = (TAU * k) / spokes;
    const point = (p: number, at: number, offset: number): XYZ => {
      const x = lerp(hub * 0.71, bore + 0.025, p);
      const a = angle + 0.29 * p + 0.087 * Math.sin(p * Math.PI);
      return [x * Math.cos(a) - at * Math.sin(a), x * Math.sin(a) + at * Math.cos(a), offset];
    };
    s.patch(
      14,
      14,
      (v, t) => {
        const width = r * (0.043 + 0.057 * (2 * t - 1) ** 4);
        return point(t, width * rounded(Math.cos(TAU * v)), 0.049 * rounded(Math.sin(TAU * v)));
      },
      metal,
      polished,
      true,
    );
    s.tube(
      14,
      6,
      (t) => point(t, 0, 0.049),
      () => 0.009,
      main ? burnt : gilt,
      polished,
    );
    const [x, y] = polar(angle + 0.29, bore + 0.046, 0);
    s.stud(x, y, face + 0.005, 0.033, blued, enamel, 12);
    s.stud(x, y, face + 0.021, 0.019, gilt, polished, 12);
  }
  s.band(hub, hub, -0.12, 0.226, burnt, knurled, 96);
  s.band(hub, hub * 0.89, 0.106, 0.028, gilt);
  s.band(hub * 0.89, 0, 0.134, 0, blued, enamel);
  s.bead(hub * 0.74, 0.138, 0.012, gilt, 64);
  s.stud(0, 0, 0.139, hub * 0.57, brass, polished, 40);
  s.stud(0, 0, 0.175, hub * 0.4, main ? 0xa01c20 : 0x055779, gem, 36);
  s.bead(hub * 0.46, 0.187, 0.011, gilt, 48);
  return metalObject(s, u);
}

/** 同模数的几个轮子以节圆相切。主轮与从轮朝向啮合点的齿相位之和恒定为半齿。 */
export function mechanism(u: Uniforms, tools: UserReport['tools']['top']) {
  const mechanism = new Group();
  const gears = tools.map((tool, i) => {
    const main = i === 0;
    const teeth = main ? driverTeeth : Math.round(14 + 14 * Math.sqrt(tool.count / tools[0].count));
    const angle = 0.91 + ((i - 1) * TAU) / 4;
    const r = main ? 0 : pitch * (driverTeeth + teeth);
    const shell = wheel(u, teeth, main ? 0xcd8844 : i % 2 ? 0x438998 : 0xb96938, main);
    shell.position.set(...polar(angle, r, 0));
    const ratio = main ? 1 : -driverTeeth / teeth;
    const initial = main ? 0 : angle + Math.PI + (driverTeeth * angle - Math.PI) / teeth;
    mechanism.add(shell);
    return { shell, ratio, initial };
  });

  const plate = new Turning();
  for (const r of [1.28, 1.346, 2.52, 2.62, 2.97]) {
    plate.bead(r, -0.36, 0.012, r > 2.6 ? blued : burnt);
  }
  plate.band(2.545, 2.61, -0.359, 0, 0x825935, engraved, 196);
  for (let i = 0; i < 144; i++) {
    const a = (i * TAU) / 144;
    const major = i % 12 === 0;
    plate.patch(1, 1, (s, t) => polar(a + (s - 0.5) * 0.005, 2.63 + t * (major ? 0.22 : 0.076), -0.355), brass, polished);
    if (major) {
      const [x, y] = polar(a, 2.91, 0);
      plate.stud(x, y, -0.35, 0.039, 0x3796a8, gem);
    }
  }
  // 同一块发蓝的底板固定所有轴心，穿过镂空时可见背后的刻度和齿轴。
  for (const { shell } of gears) {
    const { x, y } = shell.position;
    if (x !== 0 || y !== 0)
      plate.tube(
        8,
        12,
        (t) => [x * t, y * t, -0.37],
        (t) => 0.068 + 0.115 * (2 * t - 1) ** 6,
        blued,
        dark,
      );
    plate.tube(
      1,
      16,
      (t) => [x, y, -0.38 + 0.29 * t],
      () => 0.078,
      brass,
      polished,
    );
    plate.stud(x, y, -0.42, 0.21, blued, enamel);
  }
  const field = new Dust();
  for (let i = 0; i < 156; i++) {
    const a = i * 2.39996;
    field.push(
      ...polar(a, 1.18 + 1.91 * (0.5 + 0.5 * Math.sin(i * 1.167)), -0.53 - 0.36 * Math.cos(a * 3)),
      0xffb95c,
      0.018 + (0.039 * (i % 5)) / 4,
      i,
    );
  }
  const lights = field.build(u, 'alpha*=.55+.41*sin(seed*35.+uTime);');
  mechanism.add(metalObject(plate, u), lights);
  return {
    object: mechanism,
    paint(t: number, time: number) {
      mechanism.visible = t > 13.12 && t < 14.61;
      if (!mechanism.visible) return;
      const lift = phase(t, 14.209, 14.592);
      const enter = phase(t, 13.12, 13.92);
      const angle = (t - 14) * 1.45 + 0.123 * time;
      for (const { shell, ratio, initial } of gears) shell.rotation.z = initial + ratio * angle;
      lights.material.uniforms.uOpacity.value = band(t, 13.11, 13.7, 14.14, 14.54);
      const wide = phase(u.uAspect.value, 0.77, 1.55);
      mechanism.position.set(-2.72 * lift, 32.91 + 5.9 * lift, -198.62 - 12 * (1 - enter));
      // 竖屏将副轴摆到对角线上，让两侧齿尖留在画幅内。整组转动不改变节圆与啮合相位。
      mechanism.rotation.set(
        -0.13 + 0.087 * Math.sin(t * 4.29),
        -0.23 + 0.48 * (t - 14),
        lerp(-0.116, 0.144, wide) - 0.53 * lift,
        'YXZ',
      );
      const narrow = 0.704 + 0.099 * phase(u.uAspect.value, 0.464, 0.562);
      mechanism.scale.setScalar(lerp(narrow, 1.17, wide) * enter);
    },
  };
}
