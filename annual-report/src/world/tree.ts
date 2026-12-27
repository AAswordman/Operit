import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Quaternion,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import type { UserReport } from '../data/types.ts';
import { Turning, brass, gilt, metalObject, enamel, engraved, polished } from './metal.ts';
import type { Preparation } from './preparation.ts';
import { gildedTree, spring } from './grove.ts';
import { createRandom } from '../sketch/random.ts';
import { Strokes, Dust, color, type Uniforms, type XYZ } from './parts.ts';
import { band, clamp, phase, returnZ, returnY, TAU } from './path.ts';

function crown(user: UserReport) {
  const { stars, edges } = user.memoryMap;
  const points = stars.map((_, i) => {
    const y = ((i + 0.5) * 2) / stars.length - 1;
    const r = Math.sqrt(1 - y * y);
    return new Vector3(r * Math.sin(i * 2.39996), y, r * Math.cos(i * 2.39996));
  });
  const diff = new Vector3();
  const gap = 2.65 / Math.sqrt(stars.length);
  for (let pass = 0; pass < 20; pass++) {
    for (const { from, to } of edges) {
      const strength = (0.089 * (1 - pass / 20)) / Math.sqrt(Math.max(stars[from].neighbors, stars[to].neighbors));
      diff.subVectors(points[from], points[to]);
      points[from].addScaledVector(diff, -strength).normalize();
      points[to].addScaledVector(diff, strength).normalize();
    }
    for (let i = 0; i < points.length; i++) {
      for (let j = 0; j < i; j++) {
        diff.subVectors(points[i], points[j]);
        const d = diff.length();
        if (d === 0 || d >= gap) continue;
        const repulsion = (0.24 * (1 - d / gap)) / d;
        points[i].addScaledVector(diff, repulsion).normalize();
        points[j].addScaledVector(diff, -repulsion).normalize();
      }
    }
  }
  return points;
}

export function memoryTree(scene: Scene, u: Uniforms, camera: PerspectiveCamera, user: UserReport, prep: Preparation) {
  const group = new Group(),
    canopy = new Group();
  const { stars, edges } = user.memoryMap;
  const nodes = crown(user);
  const fruit = new Dust();
  const connections = new Strokes();
  const rand = createRandom(87296);
  const size = 1.33;
  const coordinate = (index: number): XYZ => {
    const v = nodes[index];
    return [v.x * size, v.y * size, v.z * size];
  };
  const max = Math.max(1, ...stars.map((s) => s.neighbors));
  const density = clamp(Math.sqrt(32 / stars.length), 0.54, 1);
  const neighbors = stars.map(() => new Set<number>());
  for (const { from, to } of edges) {
    neighbors[from].add(to);
    neighbors[to].add(from);
    connections.line(coordinate(from), coordinate(to), color(0x94d6eb));
  }
  for (let i = 0; i < nodes.length; i++) {
    const radius = density * (0.19 + 0.29 * Math.sqrt(stars[i].neighbors / max));
    fruit.push(...coordinate(i), stars[i].neighbors === 0 ? 0x9ee9ff : 0xffdb79, radius, rand(), i);
  }
  const starCloud = fruit.build(
    u,
    `
    size*=.94+.12*sin(3.*uTime+seed*110.);
    if(abs(info.z-chosen)<.01) { size*=1.55; ink=vec3(1.,.81,.42); }
  `,
  );
  const chosen = { value: 0 };
  starCloud.material.uniforms.chosen = chosen;
  starCloud.material.vertexShader = 'uniform float chosen;\n' + starCloud.material.vertexShader;
  const wires = connections.lines(u, Math.min(0.53, 27 / Math.max(1, edges.length)));
  const accents = new BufferGeometry();
  const coords = new Float32BufferAttribute(new Float32Array(Math.max(1, nodes.length) * 6), 3);
  accents.setAttribute('position', coords);
  const paths = new LineSegments(accents, new LineBasicMaterial({ color: 0xffd687, transparent: true, opacity: 0.9 }));
  paths.frustumCulled = false;
  const selected = new Dust();
  selected.push(0, 0, 0, 0xffb657, 0.86, 0);
  const marker = selected.build(u, 'size*=.92+.12*sin(uTime*3.2);');
  const decoration = prep.plan(15.26, 17.68, () => {
    const { wood, fireflies } = gildedTree(u);
    const foliage = fireflies.build(u, 'p.y+=.046*sin(seed*7.+uTime*1.6); alpha*=.5+.45*sin(seed*102.+uTime);');
    group.add(wood, spring(u), foliage);
    return foliage;
  });
  canopy.add(starCloud, wires, paths, marker);
  // 星图可旋转，绘制和点选使用相同坐标。树叶不会挡掉背面的记忆或被选中节点的连线。
  wires.material.depthTest = false;
  paths.material.depthTest = false;
  starCloud.material.depthTest = false;
  marker.material.depthTest = false;
  wires.renderOrder = 1;
  paths.renderOrder = 2;
  starCloud.renderOrder = 3;
  marker.renderOrder = 4;
  group.add(canopy);
  group.position.set(0, 33.24, -225.4);
  scene.add(group);
  const front = new Vector3(0, 0, 1);
  const target = new Quaternion();
  const rotation = new Quaternion();
  const adjustment = new Quaternion();
  const projected = new Vector3();
  let dragging = false;
  const select = (index: number, immediate = false) => {
    chosen.value = index;
    marker.position.set(...coordinate(index));
    target.setFromUnitVectors(projected.copy(nodes[index]).applyQuaternion(rotation), front).multiply(rotation);
    if (immediate) rotation.copy(target);
    let k = 0;
    for (const neighbor of neighbors[index]) {
      coords.setXYZ(k++, ...coordinate(index));
      coords.setXYZ(k++, ...coordinate(neighbor));
    }
    accents.setDrawRange(0, k);
    coords.needsUpdate = true;
  };
  if (nodes.length) select(0, true);
  const point = (index: number) => {
    projected.copy(nodes[index]).multiplyScalar(size);
    canopy.localToWorld(projected);
    return projected.project(camera);
  };
  const gesture = new Quaternion();
  return {
    neighbors,
    select,
    point,
    drag(dx: number, dy: number) {
      adjustment.setFromAxisAngle(new Vector3(1, 0, 0), dy);
      gesture.setFromAxisAngle(new Vector3(0, 1, 0), dx);
      rotation.premultiply(adjustment).premultiply(gesture);
      target.copy(rotation);
      dragging = true;
    },
    endDrag() {
      dragging = false;
    },
    nearest(x: number, y: number, w: number, h: number) {
      let picked = -1;
      let best = 28;
      for (let i = 0; i < nodes.length; i++) {
        const p = point(i);
        if (Math.abs(p.z) > 1) continue;
        const dist = Math.hypot((p.x + 1) * w * 0.5 - x, (1 - p.y) * h * 0.5 - y);
        if (dist < best) {
          picked = i;
          best = dist;
        }
      }
      return picked;
    },
    frame(t: number, time: number, delta: number, reduced: boolean) {
      group.visible = t > 15.26 && t < 17.68 && nodes.length > 0;
      if (!group.visible) return;
      const growth = band(t, 15.26, 15.86, 16.38, 17.68);
      const wide = phase(u.uAspect.value, 0.74, 1.57);
      const scale = growth * (0.912 + 0.229 * wide);
      group.scale.setScalar(Math.max(0.00001, scale));
      group.position.y = 33.29 + wide * 0.31 - 2.14 * (1 - growth);
      if (reduced) rotation.copy(target);
      else if (!dragging) rotation.slerp(target, 1 - Math.exp(-delta * 7.3));
      canopy.quaternion.copy(rotation);
      group.rotation.y = (t - 16) * 0.55;
      decoration.get().material.uniforms.uSize.value = scale;
      marker.material.uniforms.uSize.value = scale;
      starCloud.material.uniforms.uSize.value = scale;
      group.position.z = -225.4 - 3.1 * phase(t, 16.18, 17);
      group.position.x = 0.025 * Math.sin(time * 0.82);
    },
  };
}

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
  for (const { date } of links) {
    const a = angle(Date.UTC(date.year, date.month - 1, date.day));
    ring.line(pos(a, 2.05), pos(a, 3.28), color(0xffe582));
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
  return (t: number) => {
    hoop.visible = t > 16.23 && t < 17.49 && links.length > 0;
    const expansion = band(t, 16.23, 16.93, 17.16, 17.49);
    hoop.rotation.y = (1 - expansion) * 1.41;
    hoop.scale.setScalar(clamp(expansion, 0.0001, 1) * 0.793);
    hoop.position.y = returnY(t);
    hoop.position.z = returnZ(t);
    bezel.material.uniforms.uOpacity.value = phase(expansion, 0.45, 0.97);
    ink.material.uniforms.uOpacity.value = expansion * phase(expansion, 0.25, 0.6) * 0.95;
    glow.material.uniforms.uSize.value = expansion;
    glow.material.uniforms.uOpacity.value = phase(expansion, 0.28, 0.58);
  };
}
