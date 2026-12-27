import { Euler, Group, Vector3, type Scene } from 'three';
import type { ProjectReport } from '../data/types.ts';
import type { Observations, StarRange } from '../story/numbers.ts';
import { createRandom } from '../sketch/random.ts';
import { Strokes, Dust, color, type Uniforms } from './parts.ts';
import { band, orbit, phase, TAU } from './path.ts';

export function heavens(scene: Scene, u: Uniforms, project: ProjectReport, records: Observations) {
  const rand = createRandom(project.year + 177);
  const disk = new Group();
  const stars = new Dust();
  const vapor = new Dust();
  const atlas = new Strokes();
  const total = project.stars.atEnd;
  disk.position.copy(orbit);
  for (let i = 0; i < total; i++) {
    const r = Math.sqrt((i + 0.25) / total);
    const scatter = rand() + rand() + rand() - 1.5;
    const angle = ((i % 3) * TAU) / 3 + r * 6.78 + scatter * (0.33 + 0.5 * r);
    const radius = 5.21 * r;
    const x = Math.cos(angle) * radius,
      y = Math.sin(angle) * radius;
    const z = (rand() + rand() - 1) * (0.21 + 0.75 * (1 - r));
    stars.push(x, y, z, i % 5 === 0 ? 0xe8faff : 0x7bc9f7, 0.064 + rand() ** 5 * 0.215, rand(), i);
    if (i % 24 === 0) vapor.push(x, y, z, i % 72 ? 0x9b7acc : 0x47a9df, 1.12 + rand() * 0.93, rand(), i);
  }
  for (const r of [2, 4, 6.15, 6.27]) {
    const point = (a: number): [number, number, number] => [Math.cos(a) * r, Math.sin(a) * r, 0];
    for (let k = 0; k < 180; k++) atlas.line(point((k * TAU) / 180), point(((k + 0.87) * TAU) / 180), color(0xe9b66f));
  }
  const grid = atlas.lines(u, 0.31, 90);
  disk.add(grid);
  const hot = { value: project.stars.atStart };
  const count = { value: total };
  const focus = { value: records.milestone - 1 };
  const exit = new Vector3(0, 34, -93);
  const destination = { value: new Vector3() };
  for (const cloud of [stars, vapor]) {
    const dust = cloud.build(
      u,
      `
      alpha*=1.-step(uCount,info.z);
      if (info.z>=uHot) ink=mix(vec3(1.,.65,.29),vec3(1.,.93,.68),seed);
      if(info.z<uCount && abs(info.z-uFocus)<.1) {
        p=mix(p,destination,smoothstep(5.05,5.74,uStory));
        size*=3.1;
        ink=vec3(1.,.99,.76);
        alpha=1.;
      }
      alpha*=.86+.14*sin(seed*142.+uTime*1.66);
      p.z+=(1.-smoothstep(4.15,5.08,uStory))*(seed-.42)*30.;
      p.xy*=1.+.4*(1.-smoothstep(4.2,5.05,uStory));
    `,
      1,
      cloud === stars ? 1 : 0.098,
    );
    dust.material.uniforms.uCount = count;
    dust.material.uniforms.uHot = hot;
    dust.material.uniforms.uFocus = focus;
    dust.material.uniforms.destination = destination;
    dust.material.vertexShader =
      'uniform float uCount,uHot,uFocus; uniform vec3 destination;\n' + dust.material.vertexShader;
    disk.add(dust);
  }
  const star = new Dust();
  star.push(0, 0, 0, 0xffd695, 2.1, 1);
  star.push(0, 0, 0, 0xffeed3, 0.5, 1);
  const heart = star.build(u, 'alpha*=.93+.07*sin(uTime*2.);');
  disk.add(heart);
  const tunnel = new Dust();
  for (let i = 0; i < 1320; i++) {
    const d = rand() * 35;
    const a = rand() * TAU;
    const r = 0.25 + 5 * rand() ** 1.5;
    tunnel.push(
      Math.cos(a) * r,
      32.9 + Math.sin(a) * r,
      -72 - d,
      i % 4 ? 0xffd7a3 : 0x91e2ff,
      0.016 + rand() * 0.052,
      rand(),
    );
  }
  const rush = tunnel.build(u, 'p.x+=.14*sin(seed*35.+uTime*.48);');
  const portal = new Dust();
  portal.push(0, 34, -93, 0xffe0b3, 5.6, 1);
  portal.push(0, 34, -93, 0xfff2ce, 1.8, 1);
  const sun = portal.build(u, 'size *= smoothstep(5.4,6.5,uStory);');
  const stack = new Group();
  stack.add(disk, rush, sun);
  scene.add(stack);
  let turn = 0;
  let glide = 0;
  let selection: StarRange | null = null;
  const attitude = new Euler();
  const here = new Vector3();
  return {
    select(range: StarRange | null) {
      selection = range;
    },
    turn(angle: number) {
      turn = angle;
    },
    focus(rank: number) {
      focus.value = rank - 1;
    },
    pin() {
      if (focus.value < 0 || focus.value >= count.value) return null;
      const i = focus.value * 3;
      return here
        .fromArray(stars.xyz, i)
        .applyQuaternion(disk.quaternion)
        .multiplyScalar(disk.scale.x)
        .add(orbit)
        .lerp(exit, glide);
    },
    frame(t: number, time: number) {
      stack.visible = t > 3.34 && t < 7.38;
      if (!stack.visible) return;
      const show = phase(t, 3.34, 4.63);
      const direct = selection !== null && t >= 4.55 && t <= 5.68;
      if (direct && selection !== null) {
        count.value = selection.to;
        hot.value = selection.from;
      } else {
        count.value = t < 4.36 ? project.stars.atStart : records.at(t).total;
        hot.value = project.stars.atStart;
      }
      attitude.set(
        1.32 - phase(t, 5, 6.35) * 0.89,
        0.34 * Math.sin(t * 1.75),
        -0.4 + t * 0.9 + time * 0.027 + turn,
        'YXZ',
      );
      disk.quaternion.setFromEuler(attitude);
      disk.scale.setScalar(0.34 + 0.66 * show);
      glide = phase(t, 5.05, 5.74);
      disk.updateMatrixWorld();
      disk.worldToLocal(destination.value.copy(exit));
      grid.visible = t > 4.3;
      grid.material.uniforms.uOpacity.value = band(t, 4.3, 4.9, 5.56, 6.28) * 0.34;
      rush.visible = t > 4.65;
      sun.visible = t > 5.42;
    },
  };
}
