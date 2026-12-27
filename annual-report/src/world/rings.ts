import { Group, Vector3, type Scene } from 'three';
import type { UserReport } from '../data/types.ts';
import { Turning, brass, gilt, metalObject, enamel, engraved, polished } from './metal.ts';
import { Strokes, Dust, color, type Uniforms, type XYZ } from './parts.ts';
import { band, clamp, phase, returnZ, returnY, TAU } from './path.ts';

// 俯瞰回程时，两道年轮从林下浮出，在有共同记录的日期缝合。
export function yearRings(
  scene: Scene,
  u: Uniforms,
  user: UserReport,
  links: { date: { year: number; month: number; day: number } }[],
) {
  const hoop = new Group();
  // 年轮是俯视地图的墨线，叠印在地表上，不让途中的山坡截断日期。

  const ring = new Strokes(),
    stitches = new Dust();
  const first = Date.UTC(user.year, 0, 1);
  const angle = (ms: number) => (TAU * (ms - first)) / (Date.UTC(user.year + 1, 0, 1) - first);
  const pos = (a: number, r: number, h = 0): XYZ => [Math.sin(a) * r, h, -Math.cos(a) * r];
  for (const r of [2.12, 2.22, 3.12, 3.25]) {
    for (let i = 0; i < 168; i++)
      ring.line(pos((i * TAU) / 168, r), pos(((i + 1) * TAU) / 168, r), color(r < 3 ? 0x88dada : 0xffcd8b));
  }
  const mount = new Turning();
  mount.band(3.13, 3.239, -0.023, 0, 0x844618, engraved, 240);
  mount.band(2.138, 2.201, -0.019, 0, 0x175165, enamel, 180);
  for (const r of [2.112, 2.209, 3.109, 3.25]) mount.bead(r, -0.007, 0.016, gilt, 186);
  for (let i = 0; i < 12; i++) {
    const day = angle(Date.UTC(user.year, i, 1));
    const [x, , z] = pos(day, 3.185);
    mount.stud(x, -z, -0.016, 0.045, brass, polished);
  }
  const bezel = metalObject(mount, u);
  bezel.rotation.x = -Math.PI * 0.5;
  bezel.material.transparent = true;
  bezel.material.depthTest = false;
  bezel.material.depthWrite = false;
  bezel.renderOrder = 41;
  const max = Math.max(...user.activity.days.map((day) => day.messages), 1);
  for (const day of user.activity.days) {
    if (!day.messages) continue;
    const a = angle(Date.parse(day.date));
    ring.line(pos(a, 2.23), pos(a, 2.28 + Math.sqrt(day.messages / max) * 0.66), color(0x93ffdf));
  }
  const dots: Vector3[] = [];
  for (const { date } of links) {
    const a = angle(Date.UTC(date.year, date.month - 1, date.day));
    ring.line(pos(a, 2.05), pos(a, 3.28), color(0xffe582));
    dots.push(new Vector3(...pos(a, 3.15)));
    stitches.push(...pos(a, 3.15), 0xffcf56, 0.77, a);
  }
  const glow = stitches.build(u, 'size*=.93+.12*sin(uTime*2.+seed);');
  const ink = ring.lines(u, 0.94);
  for (const item of [ink, glow]) {
    item.material.depthTest = false;
    item.renderOrder = 42;
  }
  hoop.add(bezel, ink, glow);
  hoop.position.set(0, 31.3, -233.7);
  scene.add(hoop);
  const cursor = new Vector3();
  let yaw = Math.atan2(dots[0].x, -dots[0].z);
  return {
    point(index: number) {
      return cursor.copy(dots[index]).applyMatrix4(hoop.matrixWorld);
    },
    frame(t: number, dt: number, reduced: boolean, index: number) {
      hoop.visible = t > 16.23 && t < 17.49 && links.length > 0;
      const expansion = band(t, 16.23, 16.93, 17.16, 17.49);
      // 让选中的发布日沿最短圆弧转到指示线处，所有消息刻度和版本标记随同一个圆盘移动。
      const selected = dots[index];
      const target = Math.atan2(selected.x, -selected.z);
      const delta = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
      yaw += delta * (reduced || expansion < 0.14 ? 1 : 1 - Math.exp(-dt * 10));
      hoop.rotation.y = yaw + (1 - expansion) * 1.41;
      hoop.scale.setScalar(clamp(expansion, 0.0001, 1) * 0.793);
      hoop.position.y = returnY(t);
      hoop.position.z = returnZ(t);
      bezel.material.uniforms.uOpacity.value = phase(expansion, 0.45, 0.97);
      ink.material.uniforms.uOpacity.value = expansion * phase(expansion, 0.25, 0.6) * 0.95;
      glow.material.uniforms.uSize.value = expansion;
      glow.material.uniforms.uOpacity.value = phase(expansion, 0.28, 0.58);
    },
  };
}
