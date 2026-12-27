import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineSegments,
  Points,
  ShaderMaterial,
  Vector3,
  type Texture,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import type { MemoryMap, UserReport } from '../data/types.ts';
import type { Preparation } from './preparation.ts';
import { floweringTree, nightLake, shoreline } from './grove.ts';
import { reflectInWater } from './reflections.ts';
import { type Uniforms } from './parts.ts';
import { band, clamp, phase } from './path.ts';

// 创建日期决定树冠层次，排序只决定位置，原始索引直接对应本机的关联边。
function branches(stars: MemoryMap['stars']) {
  const order = stars.map((_, i) => i).sort((i, j) => stars[i].date.localeCompare(stars[j].date));
  const tips = stars.map(() => new Vector3());
  const count = stars.length;
  const sparse = count <= 10;
  order.forEach((i, k) => {
    if (sparse) {
      const top = k === count - 1 && count % 2 === 1;
      const pairs = Math.floor(count / 2);
      const level = (Math.floor(k / 2) + 0.5) / Math.max(1, pairs);
      const sign = k % 2 === 0 ? -1 : 1;
      const distance = 0.607 + 0.528 * Math.sin(level * Math.PI) + 0.053 * Math.sin(k * 2.74);
      const y = -0.818 + level * (count % 2 === 0 ? 2.338 : 2.063);
      if (top) tips[i].set(count === 1 ? 0.049 : -0.148, count === 1 ? 0.63 : 1.486, 0.082);
      else {
        // 相邻两层朝相反的斜面伸展，转到侧面也能看清成对的枝端。
        const depth = sign * (Math.floor(k / 2) % 2 ? 1 : -1) * (0.412 + 0.211 * Math.sin(level * Math.PI));
        tips[i].set(sign * distance, y + sign * (0.082 - 0.039 * level), depth);
      }
    } else {
      const t = (k + 0.68) / count;
      const height = t * 2 - 1;
      const a = 2.399963 * k + 0.42;
      const radius = Math.sqrt(1 - height * height);
      tips[i].set(1.42 * radius * Math.cos(a), 0.52 + 1.054 * height, radius * Math.sin(a) * 1.18);
    }
  });
  return { tips, order };
}

function threads(edges: MemoryMap['edges'], tips: Vector3[], u: Uniforms, chosen: { value: number }) {
  const pos: number[] = [],
    pairs: number[] = [];
  const steps = edges.length > 320 ? 5 : 24;
  const p = new Vector3();
  for (const { from, to } of edges) {
    const a = tips[from],
      b = tips[to];
    // 同侧的两条记忆之间用外弧，避免金线穿过日期和标题。
    const vertical = 1 - phase(Math.abs(a.x - b.x), 0.16, 0.72);
    const bow = Math.sign(a.x + b.x) * vertical * Math.min(0.408, 0.67 * Math.abs(a.y - b.y));
    const arc = Math.min(0.38, a.distanceTo(b) * 0.24) * (1 - vertical * 0.82);
    function knot(t: number) {
      p.lerpVectors(a, b, t);
      const curve = 4 * t * (1 - t);
      pos.push(p.x + curve * bow, p.y + arc * curve, p.z + 0.17 * curve);
      pairs.push(from, to, t);
    }
    for (let j = 0; j < steps; j++) {
      knot(j / steps);
      knot((j + 1) / steps);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('pair', new Float32BufferAttribute(pairs, 3));
  const links = new LineSegments(
    geo,
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ...u,
        chosen,
        base: { value: tips.length <= 10 ? 0.55 : Math.min(0.151, 2.85 / Math.max(1, edges.length)) },
      },
      vertexShader: `
      uniform float chosen;
      attribute vec3 pair;
      varying float activeLink,t;
      void main(){
        activeLink=1.-step(.5,min(abs(pair.x-chosen),abs(pair.y-chosen)));
        t=chosen==pair.y?1.-pair.z:pair.z;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform float uTime,base;
      varying float activeLink,t;
      void main(){
        float pulse=exp(-abs(t-fract(uTime*.24))*13.);
        vec3 ink=mix(vec3(.79,.69,.467),vec3(1.,.806,.435)+vec3(.0,.137,.46)*pulse,activeLink);
        gl_FragColor=vec4(ink,mix(base,.886+.114*pulse,activeLink));
      }`,
    }),
  );
  links.renderOrder = 5;
  return links;
}

function lanterns(stars: MemoryMap['stars'], tips: Vector3[], u: Uniforms, chosen: { value: number }) {
  const g = new BufferGeometry();
  const peak = Math.max(1, ...stars.map((s) => s.neighbors));
  const focus = new Float32BufferAttribute(new Float32Array(stars.length), 1);
  g.setAttribute(
    'position',
    new Float32BufferAttribute(
      tips.flatMap((p) => p.toArray()),
      3,
    ),
  );
  g.setAttribute(
    'indexInMap',
    new Float32BufferAttribute(
      stars.map((_, i) => i),
      1,
    ),
  );
  g.setAttribute(
    'power',
    new Float32BufferAttribute(
      stars.map((s) => Math.sqrt(s.neighbors / peak)),
      1,
    ),
  );
  g.setAttribute('connected', focus);
  const material = new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { ...u, chosen, density: { value: clamp(Math.sqrt(10 / stars.length), 0.34, 1) } },
    vertexShader: `
      uniform float uTime,uPixels,chosen,density;
      attribute float indexInMap,power,connected;
      varying float selected,linked;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        selected=1.-step(.5,abs(indexInMap-chosen));
        linked=connected;
        float scale=length(modelMatrix[0].xyz);
        float diameter=(.384+.13*power)*density+.34*selected+.143*linked;
        gl_PointSize=clamp(diameter*uPixels*scale/max(-p.z,.25),1.,180.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader: `
      varying float selected,linked;
      uniform float density;
      void main(){
        vec2 p=abs(gl_PointCoord*2.-1.);
        float d=length(p);
        float star=pow(sqrt(p.x)+sqrt(p.y),2.);
        float body=1.-smoothstep(.3,.46,star);
        float pearl=1.-smoothstep(.077,.119,d);
        vec3 hue=mix(vec3(.52,.825,.942),vec3(1.,.773,.394),linked);
        hue=mix(hue,vec3(1.,.626,.218),selected);
        float glow=(.29*exp(-d*3.89)+.43*exp(-d*d*14.))*(.86+.31*linked+.66*selected);
        float core=max(body,pearl);
        float edge=1.-smoothstep(.004,.013,abs(d-.25));
        float ink=glow+core+edge*selected*.76;
        gl_FragColor=vec4(mix(hue,vec3(1.,.996,.848),core),clamp(ink*mix(.36+.33*density,1.,max(linked,selected))*(1.-smoothstep(.83,1.,d)),0.,1.));
      }`,
  });
  const lights = new Points(g, material);
  lights.renderOrder = 7;
  return { lights, focus };
}

export function memoryTree(
  scene: Scene,
  u: Uniforms,
  camera: PerspectiveCamera,
  user: UserReport,
  prep: Preparation,
  mirror: Texture,
) {
  const { stars, edges } = user.memoryMap;
  const { tips, order } = branches(stars);
  const stage = new Group(),
    tree = new Group();
  const neighbors = stars.map(() => new Set<number>());
  for (const { from, to } of edges) {
    neighbors[from].add(to);
    neighbors[to].add(from);
  }
  const chosen = { value: 0 };
  const { lights, focus } = lanterns(stars, tips, u, chosen);
  tree.add(lights, threads(edges, tips, u, chosen));
  const decoration = prep.plan(15.26, 17.68, () => {
    const plant = floweringTree(u, tips, stars);
    reflectInWater(plant);
    tree.add(plant);
    return plant;
  });
  stage.add(tree, nightLake(u, mirror));
  scene.add(stage);
  const scratch = new Vector3();
  let yaw = 0,
    target = 0;
  const point = (index: number) => scratch.copy(tips[index]).applyMatrix4(tree.matrixWorld).project(camera);
  function select(index: number, immediate = false) {
    chosen.value = index;
    for (let j = 0; j < stars.length; j++) focus.setX(j, neighbors[index].has(j) ? 1 : 0);
    focus.needsUpdate = true;
    // 小样本的各个日期天然错位。密集星图才需要把背面的点转到前面。
    if (stars.length > 10) {
      const a = -Math.atan2(tips[index].x, tips[index].z);
      target = yaw + Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw));
    }
    if (immediate) yaw = target;
  }
  let dragging = false;
  return {
    order,
    neighbors,
    select,
    point,
    level() {
      return stage.visible ? stage.position.y + shoreline * stage.scale.y : null;
    },
    drag(dx: number) {
      yaw += dx;
      target = yaw;
      dragging = true;
    },
    endDrag() {
      dragging = false;
    },
    nearest(x: number, y: number, w: number, h: number) {
      let picked = -1,
        best = 26;
      for (let i = 0; i < stars.length; i++) {
        const p = point(i);
        if (Math.abs(p.z) > 1) continue;
        const d = Math.hypot((p.x + 1) * w * 0.5 - x, (1 - p.y) * h * 0.5 - y);
        if (d < best) {
          best = d;
          picked = i;
        }
      }
      return picked;
    },
    frame(t: number, time: number, dt: number, reduced: boolean) {
      stage.visible = t > 15.26 && t < 17.68;
      u.uGrove.value = band(t, 15.36, 15.89, 16.19, 16.79);
      if (!stage.visible) return;
      decoration.get();
      if (!dragging) yaw = reduced ? target : yaw + (target - yaw) * (1 - Math.exp(-dt * 9.74));
      const aspect = u.uAspect.value;
      const wide = phase(aspect, 0.96, 1.54);
      const growth = band(t, 15.26, 15.904, 16.31, 17.58);
      const scale = clamp(0.905 + 0.252 * wide - 0.042 * phase(aspect, 0.53, 0.83), 0.7, 1.19);
      stage.scale.setScalar(Math.max(0.0001, growth * scale));
      stage.position.set(0.31 * wide, 32.892 + wide * 0.79 - 1.87 * (1 - growth), -225.4 - 3.1 * phase(t, 16.18, 17));
      tree.rotation.y = yaw + 0.36 * (t - 16);
      tree.rotation.z = 0.004 * Math.sin(time * 0.54);
    },
  };
}
