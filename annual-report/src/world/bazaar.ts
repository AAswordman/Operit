import type { Scene } from 'three';
import type { MarketType, ProjectReport } from '../data/types.ts';
import { createRandom } from '../sketch/random.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import { band, phase, river, TAU } from './path.ts';
import { Waterfront, gold } from './waterfront.ts';

/** 四类作品各形成一道灯流。沿岸亭阁与灯笼只负责照亮码头。 */
export function bazaar(scene: Scene, u: Uniforms, project: ProjectReport) {
  const stalls = new Waterfront();
  const market = new Dust();
  const rand = createRandom(project.year + 200);
  const types: MarketType[] = ['script', 'package', 'skill', 'mcp'];
  const hues = [0xff8953, 0xffc264, 0x70f1f7, 0xe6a4ff];
  types.forEach((kind, i) => {
    const n = project.market.newEntries[kind];
    const side = i % 2 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const t = (k + rand()) / n;
      const a = (i * TAU) / 4 + 7.1 * t;
      market.push(
        side * (1.1 + rand() * 0.51) + Math.sin(a) * 1.24,
        t * 12 + 1.54 + rand() * 0.66,
        -56 - t * 12 - 2.2 * rand(),
        hues[i],
        0.037 + 0.088 * rand(),
        rand(),
        t,
      );
    }
  });
  const roofs = [0x953a29, 0x196479, 0x56414f, 0x236071];
  for (let i = 0; i < 20; i++) {
    const d = 47.4 + i * 1.12;
    const height = 2.77 + Math.sin(i * 0.65) * 0.72 + (i % 4) * 0.43;
    const side = i % 2 ? -1 : 1;
    const x = river(d) + side * (3.53 + rand() * 0.24);
    stalls.house(
      { x, d, width: 1.98, length: 1.81, height, base: 0.28, side, roof: roofs[i % 4], wall: 0x9b452c },
      0,
      'stall',
    );
  }
  for (let level = 0; level < 4; level++) {
    const depth = 52 + level * 4.7;
    const line = (s: number): XYZ => [
      river(depth) + (s - 0.5) * 7.42,
      6.12 + level * 0.51 + Math.pow((s - 0.5) * 2, 2) * 1.81,
      -depth + Math.sin(s * 5) * 0.53,
    ];
    stalls.skin.tube(36, 5, line, () => 0.012, 0xca8148, gold);
    for (const end of [0, 1]) {
      const [x, y, z] = line(end);
      stalls.post(x, 0.295, z, y - 0.2, 0.066);
    }
    for (let j = 1; j < 14; j++) {
      const [x, y, z] = line(j / 14);
      const r = j % 2 === 0 ? 0.091 : 0.12;
      stalls.lamp([x, y - 1.37 * r, z], r, j % 2 === 0 ? 0xffab42 : 0xff3a1f);
    }
  }
  const port = stalls.build(u);
  const trail = market.build(
    u,
    `
    float rise=smoothstep(3.62,4.93,uStory);
    p.x+=sin(info.z*11.+uStory*2.85+uTime*.24)*(.39+1.14*rise);
    p.y+=sin(seed*8.+uTime*.62)*.27+rise*(4.+seed*3.);
    p.z+=sin(seed*11.+uTime*.13)*.8;
    size*=1.+rise*.77;
  `,
  );
  scene.add(port, trail);
  return (t: number) => {
    port.visible = t > 2.05 && t < 4.88;
    port.scale.y = Math.max(0.01, phase(t, 2.05, 2.87));
    trail.visible = t > 3.14 && t < 5.01;
    trail.material.uniforms.uOpacity.value = band(t, 3.14, 3.85, 4.55, 5.01);
  };
}
