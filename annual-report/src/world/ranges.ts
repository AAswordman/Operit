import { DoubleSide, Group, Mesh, ShaderMaterial } from 'three';
import type { UserReport } from '../data/types.ts';
import { calendar } from '../story/numbers.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import { clamp, lerp, phase } from './path.ts';
import { Surface } from './surface.ts';
import { grain } from './sky.ts';

const inks = [
  0x0b2839, 0x0b3546, 0x124a58, 0x1c5562, 0x205e69, 0x2a6a75, 0x377685, 0x438791, 0x65999a, 0x7ba2a2, 0x95aab2, 0xb9aca1,
];

const fragment = `
  uniform float uTime;
  varying vec3 p, face, ink;
  varying float ridge, row;
  ${grain}

  void main(){
    vec3 n=normalize(face);
    if(n.y<0.)n=-n;
    float month=row/11.;
    float fold=abs(ridge);
    float steep=1.-n.y;
    float key=clamp(dot(n,normalize(vec3(.62,.51,-.53))),0.,1.);
    vec2 point=p.xy*vec2(1.52,.87)+vec2(p.z*.49,p.z*.36);
    float large=noise(point*1.6);
    float middle=noise(point*4.76+large);
    float grit=noise(point*vec2(18.,5.2)+middle*2.1);
    float strata=.48*large+.32*middle+.20*grit;
    // 沿岩层的裂纹、冷暖坡面和低处的晨雾独立于峰顶数据，只改变表面受光。
    float veins=abs(fract(strata*3.1+p.y*.29)-.5);
    float brush=1.-smoothstep(.013,.046+fwidth(veins)*.53,veins);
    float halo=exp(-fold*12.);
    vec3 dusk=mix(vec3(.029,.068,.146),vec3(.71,.595,.52),month);
    vec3 stone=mix(dusk,ink,.68);
    stone*=.59+.29*strata+.19*n.y;
    stone+=vec3(.035,.139,.144)*(.32+steep)*strata*(1.-month);
    stone+=vec3(.12,.126,.088)*brush*(.065+.3*key);
    vec3 sunlight=mix(vec3(.84,.73,.41),vec3(1.,.57,.293),month);
    float exposure=key*(.34+.57*strata);
    stone+=sunlight*(.19+.21*month)*exposure;
    stone+=vec3(.62,.364,.149)*halo*exposure*.41;
    float frost=clamp((middle-.18)*1.2,0.,1.);
    stone=mix(stone,vec3(.998,.805,.538),halo*frost*(.11+.35*month));
    float drift=noise(vec2(p.x*.46+uTime*.021,p.y*1.75+p.z*.38));
    float veil=smoothstep(.02,.91,fold+.31*drift)*smoothstep(-.13,.44,month+.08);
    vec3 vapour=mix(vec3(.24,.53,.57),vec3(.97,.744,.562),month);
    stone=mix(stone,vapour,(.23+.69*drift)*veil);
    stone=mix(stone,vec3(.956,.766,.58),.42*pow(month,2.3));
    stone+=.041*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(stone,1.);
  }
`;

/** 山势取五日加权均值，星点位置按日历顺序、大小按单日消息数。缺失月份不造峰，月初月末仍按连续日期计算。 */
export function timeRanges(u: Uniforms, user: UserReport) {
  const { days } = calendar(user);
  const highest = Math.max(1, ...days.map((d) => d.messages));
  const series = days.map((day, i) => {
    let sum = 0,
      weight = 0;
    for (let j = Math.max(0, i - 2); j <= Math.min(days.length - 1, i + 2); j++) {
      const w = 3 - Math.abs(i - j);
      sum += days[j].messages * w;
      weight += w;
    }
    return { ...day, mean: sum / weight };
  });
  const max = Math.max(1, ...series.map((d) => d.mean));
  const ridges = new Surface(),
    lights = new Dust();
  for (let m = 0; m < 12; m++) {
    const month = series.filter((day) => day.date.month === m + 1);
    if (!month.length) continue;
    const at = (i: number) => month[clamp(i, 0, month.length - 1)].mean / max;
    const tangent = (i: number) => {
      const left = at(i) - at(i - 1),
        right = at(i + 1) - at(i);
      return left * right <= 0 ? 0 : (2 * left * right) / (left + right);
    };
    function height(i: number) {
      const n = Math.floor(i),
        s = i - n;
      return lerp(at(n), at(n + 1), s * s * (3 - 2 * s)) + s * (1 - s) * ((1 - s) * tangent(n) - s * tangent(n + 1));
    }
    const width = 6.7 + m * 0.78;
    const z = -160.13 - m * 1.69;
    const bottom = 28.86 + m * 0.112;
    const crest = (i: number, t: number): XYZ => {
      const x = width * ((i - 15) / 15);
      const h = Math.pow(height(i), 0.72) * 2.76;
      const k = Math.abs(t);
      const furrow = Math.sin(2.37 * x + m * 2.37) + 0.35 * Math.sin(6.1 * x - 0.76 * m + t);
      return [
        x + k * (0.22 * Math.sin(x * 1.67 + m) + 0.14 * furrow),
        bottom + h - (1.75 + h * 0.55) * Math.pow(k, 1.54) + 0.23 * furrow * k * (1 - k),
        z + 0.43 * Math.sin(3.2 * m + x * 0.61) + 0.24 * Math.cos(1.21 * m - 0.83 * x) + t * 1.14,
      ];
    };
    // 最后一个可用日期以外只有地貌，没有数据点。让两侧素坡伸入雾中，宽屏不会看见网格端面。
    const last = month.length - 1;
    const boundary = (i: number, t: number): XYZ => {
      const p = crest(clamp(i, 0, last), t);
      const beyond = i - clamp(i, 0, last);
      p[0] += (beyond * width) / 15;
      const shoulder =
        0.74 + 0.41 * Math.cos(i * 0.79 + m * 2.56) + 0.17 * Math.sin(i * 1.84 - m) + 0.15 * Math.cos(i * 0.37 + m);
      p[1] = lerp(p[1], bottom + shoulder - 2.31 * Math.pow(Math.abs(t), 1.54), phase(Math.abs(beyond), 0, 3.44));
      return p;
    };
    const index = (s: number) => {
      const k = s * 228;
      if (k < 24) return -36 * (1 - k / 24) ** 1.42;
      if (k > 204) return 30 + 36 * ((k - 204) / 24) ** 1.42;
      return (k - 24) / 6;
    };
    ridges.patch(228, 16, (s, t) => boundary(index(s), t * 2 - 1), inks[m], m);
    ridges.patch(
      228,
      1,
      (s, t) => {
        const p = boundary(index(s), 1);
        p[1] -= t * 8;
        return p;
      },
      inks[m],
      m,
    );
    month.forEach((day, i) => {
      if (!day.messages) return;
      const [x, y, depth] = crest(i, 0);
      const ratio = day.messages / highest;
      lights.push(
        x,
        y + 0.036,
        depth + 0.01,
        ratio === 1 ? 0xff7b28 : 0xffda82,
        ratio === 1 ? 0.794 : 0.092 + Math.sqrt(ratio) * 0.283,
        m * 0.37 + i * 0.16,
      );
    });
  }
  const mountain = new Group();
  const rock = new Mesh(
    ridges.geometry(),
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...u },
      vertexShader: `
      attribute float finish;
      attribute vec3 tint;
      varying vec3 p,face,ink;
      varying float ridge,row;
      void main(){
        p=position;face=normal;ink=tint;
        ridge=uv.y*2.-1.;row=finish;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: fragment,
    }),
  );
  mountain.add(rock, lights.build(u, 'alpha*=.88+.15*sin(seed*36.+uTime*.89);'));
  return mountain;
}
