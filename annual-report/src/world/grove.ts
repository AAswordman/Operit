import {
  AdditiveBlending,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  type Texture,
  type Vector3,
} from 'three';
import type { MemoryMap } from '../data/types.ts';
import { localDate } from '../data/format.ts';
import { createRandom } from '../sketch/random.ts';
import { color, type Uniforms, type XYZ } from './parts.ts';
import { lerp, TAU } from './path.ts';
import { grain } from './sky.ts';
import { Surface } from './surface.ts';

export const shoreline = -1.49;
type Curve = (t: number) => XYZ;

function arch(a: XYZ, b: XYZ, c: XYZ, d: XYZ): Curve {
  return (t) => {
    const u = 1 - t;
    const coord = (i: number) => u * u * u * a[i] + 3 * t * u * (u * b[i] + t * c[i]) + t * t * t * d[i];
    return [coord(0), coord(1), coord(2)];
  };
}

// 垂花按枝梢结簇。先画低亮度的花影，再让有深度的独立花瓣沿枝梢落下。
class Bloom {
  private readonly points: number[] = [];
  private readonly ink: number[] = [];
  private readonly detail: number[] = [];
  add(p: XYZ, tint: number, size: number, seed: number, kind: number) {
    this.points.push(...p);
    this.ink.push(...color(tint));
    this.detail.push(size, seed, kind);
  }
  build(u: Uniforms, n: number) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    g.setAttribute('tint', new Float32BufferAttribute(this.ink, 3));
    g.setAttribute('traits', new Float32BufferAttribute(this.detail, 3));
    const m = new ShaderMaterial({
      uniforms: { ...u, density: { value: n < 3 ? 0.82 : 0.26 + 0.176 * Math.min(1, 28 / n) } },
      depthWrite: false,
      transparent: true,
      blending: AdditiveBlending,
      vertexShader: `
        uniform float uTime,uPixels,uStory,density;
        attribute vec3 traits,tint;
        varying vec3 hue;
        varying float weight,angle,kind;
        void main(){
          vec3 p=position;
          float seed=traits.y;
          kind=traits.z;
          float clock=uTime*.48+uStory*3.;
          float gust=sin(clock+p.x*2.7+p.y*1.6+p.z);
          float flicker=sin(seed*93.+uTime*(.9+seed));
          angle=seed*14.+gust*.47;
          weight=density;
          if(kind>1.5){
            float life=fract(seed+clock*(.054+.073*seed));
            p.y-=life*1.83;
            p.x+=sin(6.*life+21.*seed)*.18+life*.43;
            p.z+=.37*cos(10.*seed+life*4.);
            angle+=9.*life;
            weight*=sin(3.14159*life)*smoothstep(-1.47,-1.24,p.y);
          }
          p.x+=.026*gust;
          p.y+=.009*cos(clock*1.3-p.x*2.8+p.z);
          vec4 point=modelViewMatrix*vec4(p,1.);
          float scale=length(modelMatrix[0].xyz);
          float diameter=uPixels*traits.x*scale/max(.24,-point.z);
          gl_Position=projectionMatrix*point;
          gl_PointSize=clamp(diameter,1.,116.);
          weight*=min(1.,diameter)*smoothstep(.0,.34,scale);
          if(kind<.5)weight*=.153;
          else weight*=.78+.22*flicker;
          hue=tint*(.51+.49*smoothstep(-1.37,1.1,p.z));
        }`,
      fragmentShader: `
        varying vec3 hue;
        varying float weight,angle,kind;
        void main(){
          vec2 q=gl_PointCoord*2.-1.;
          float r=dot(q,q);
          if(r>1.)discard;
          if(kind<.5){
            gl_FragColor=vec4(hue,weight*exp(-r*4.1));
            return;
          }
          vec2 v=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*q;
          float d=length(v*vec2(1.,2.13));
          float petal=(1.-smoothstep(.23,.92,d))*.98+.14*exp(-r*3.7);
          gl_FragColor=vec4(hue,weight*petal);
        }`,
    });
    const petals = new Points(g, m);
    petals.frustumCulled = false;
    petals.renderOrder = 2;
    return petals;
  }
}

function wood(u: Uniforms, body: Surface) {
  return new Mesh(
    body.geometry(),
    new ShaderMaterial({
      uniforms: { ...u },
      side: DoubleSide,
      vertexShader: `
      varying vec3 facing,p,view;
      varying vec2 st;
      varying float layer;
      attribute float finish;
      void main(){
        layer=finish;
        st=uv;p=position;
        facing=normalMatrix*normal;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        view=-eye.xyz;
        gl_Position=projectionMatrix*eye;
      }`,
      fragmentShader: `
      varying vec3 facing,p,view;
      varying vec2 st;
      varying float layer;
      uniform float uTime;
      ${grain}
      void main(){
        vec3 n=normalize(facing);
        vec3 v=normalize(view);
        float crest=1.-clamp(abs(dot(n,v)),0.,1.);
        float blue=max(0.,dot(n,normalize(vec3(-.86,.51,.15))));
        float gold=pow(max(0.,dot(n,normalize(vec3(.81,.39,-.13)))),2.);
        float stria=noise(vec2(22.*st.x+sin(st.y*8.),st.y*3.));
        vec3 col=mix(vec3(.019,.048,.099),vec3(.105,.199,.324),stria*.8);
        col+=vec3(.19,.49,.72)*blue*(.31+.64*crest);
        col+=vec3(.51,.583,.6)*gold*(.47+stria*.42);
        col+=vec3(.24,.42,.44)*pow(crest,3.3)*(.31+.55*stria);
        if(layer>.5){
          float pulse=.48+.52*cos(3.7*p.y-1.16*uTime+4.*p.z);
          col=mix(vec3(.37,.61,.74),vec3(.99,.92,.66),pulse)*(.69+.31*stria);
        }
        if(layer>1.5) col=vec3(.026,.085,.14)+vec3(.31,.45,.51)*smoothstep(.53,.95,n.y)*stria;
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
}

// 花冠由弯曲的双面瓣片生成。以星点为花心，根部重叠的阴影、纵向脉纹和半透明花缘在片元中计算。
function corollas(u: Uniforms, petals: Surface) {
  const material = new ShaderMaterial({
    uniforms: { ...u },
    side: DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: `
      attribute vec3 tint;
      attribute float finish;
      varying vec3 pigment,N,E;
      varying float seed;
      varying vec2 curve;
      uniform float uTime;
      void main(){
        vec3 p=position;
        curve=uv;
        pigment=tint;
        seed=finish;
        float bend=sin(uTime*.72+p.x*2.2+p.z+seed*.53);
        p.y+=bend*.016*curve.y*curve.y;
        N=normalMatrix*normal;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        E=-eye.xyz;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 pigment,N,E;
      varying vec2 curve;
      varying float seed;
      ${grain}
      void main(){
        vec3 n=normalize(N),v=normalize(E);
        float a=abs(dot(n,v));
        float light=dot(n,normalize(vec3(.29,.72,-.68)));
        float t=curve.y;
        float u=abs(2.*curve.x-1.);
        float vein=curve.x*31.+.5*sin(t*3.7+seed);
        float stria=.7*noise(vec2(vein,t*3.1+seed))+.3*noise(vec2(vein*2.,t*7.));
        float edge=smoothstep(.935,1.,u)+smoothstep(.958,1.,t);
        float rib=exp(-u*29.);
        float up=t*(.65+.35*stria);
        vec3 deep=vec3(.028,.109,.193);
        vec3 satin=pigment*(.52+.38*abs(light)+.2*stria);
        vec3 col=mix(deep,satin,up*.76+.18);
        col+=vec3(.92,.49,.11)*exp(-t*4.8)*(.66+.34*stria);
        col+=vec3(.53,.82,.84)*(pow(max(0.,1.-a),2.7)*.37+rib*.24)*t;
        col+=mix(vec3(.84,.99,.91),vec3(.99,.74,.47),smoothstep(.26,.89,t))*min(1.,edge)*.53;
        gl_FragColor=vec4(col,.95-.15*t);
      }`,
  });
  const flower = new Mesh(petals.geometry(), material);
  flower.renderOrder = 1;
  return flower;
}

function openFlower(
  petals: Surface,
  stems: Surface,
  bloom: Bloom,
  tip: Vector3,
  radius: number,
  detailed: boolean,
  tint: number,
) {
  const rand = createRandom(7820);
  const [x, y, z] = tip.toArray();
  const base = y - (detailed ? 0.416 : 0.292) * radius;
  const layers = detailed ? 3 : 2;
  for (let k = 0; k < layers; k++) {
    const n = (detailed ? 10 : 7) - 2 * k;
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n + k * 0.42;
      const tilt = rand() * 0.32 - 0.16;
      const dx = Math.cos(a),
        dz = Math.sin(a);
      const length = (1.03 - 0.21 * k) * (0.91 + rand() * 0.19);
      const rise = 0.433 + 0.159 * k + 0.071 * rand();
      petals.patch(
        detailed ? 14 : 6,
        detailed ? 22 : 9,
        (s, t) => {
          const across = 2 * s - 1;
          const profile = Math.sin(Math.PI * t) ** 0.79;
          const width = across * profile * (0.255 + 0.059 * k) * (0.62 + 0.75 * t);
          const cup = 0.19 * profile * across * across;
          const reach = length * t ** 1.21 + Math.sin(Math.PI * t) * 0.087;
          const arch = rise * t + 0.157 * t ** 5 + cup + tilt * width + 0.033 * Math.sin(t * 4.17 + across);
          // 前低后高，让花心在转动后仍然能读到，轮廓留出层叠的负形。
          return [
            x + radius * (reach * dx - width * dz),
            base + radius * (arch - (detailed ? 0.467 : 0.324) * reach * dz),
            z + radius * (reach * dz + width * dx),
          ];
        },
        k === 0 ? tint : k === 1 ? 0x90ead9 : 0xf5d7aa,
        i + k * 0.31,
      );
    }
  }
  if (!detailed) return;
  for (let i = 0; i < 37; i++) {
    const a = (TAU * i) / 37;
    const r = radius * (0.073 + 0.198 * rand());
    const dx = r * Math.cos(a),
      dz = r * Math.sin(a);
    const h = radius * (0.402 + 0.237 * rand());
    const path: Curve = (t) => [x + dx * t * t, base + h * t, z + dz * t * t];
    stems.tube(11, 4, path, () => 0.0036, 0, 1);
    const p = path(1);
    stems.turn(p[0], p[2], 8, 6, (t) => [0.013 * Math.sin(t * Math.PI), p[1] + 0.049 * (t - 0.5)], 0, 1);
    bloom.add(p, 0xffc666, 0.132, rand(), 0);
  }
}

function sapling(buds: Surface, body: Surface, bloom: Bloom, trunk: Curve) {
  const rand = createRandom(2771);
  // 新芽上交错的长叶沿螺线展开，叶梢回卷，保留一朵花独立的轮廓。
  for (let k = 0; k < 11; k++) {
    const start = trunk(0.016 + 0.044 * k);
    const angle = k * 2.39996 + 0.46,
      dx = Math.cos(angle),
      dz = Math.sin(angle);
    const reach = (1.394 - rand() * 0.53) * (1 - k * 0.041);
    const height = 0.23 + rand() * 0.27 + k * 0.03;
    const leaf = (s: number, t: number): XYZ => {
      const side = s * 2 - 1;
      const sideWidth = side * (0.16 + reach * 0.12) * Math.sin(Math.PI * t) ** 0.94;
      const r = reach * (t * t * 0.51 + t * 0.49);
      const curl =
        height * t +
        (0.37 - 0.018 * k) * Math.sin(t * Math.PI) +
        0.127 * sideWidth * side +
        0.043 * t * t * Math.cos(6 * angle + t * 3);
      return [start[0] + dx * r - sideWidth * dz, start[1] + curl, start[2] + dz * r + sideWidth * dx];
    };
    buds.patch(8, 24, leaf, k % 2 ? 0x5fc1b9 : 0x5e99c6, 0);
    body.tube(
      26,
      4,
      (t) => leaf(0.5, t),
      (t) => 0.009 * (1 - t) + 0.001,
      0,
      1,
    );
    for (let j = 0; j < 18; j++) {
      const p = leaf(rand(), 0.24 + 0.76 * rand());
      bloom.add(p, 0x8dffef, 0.028 + rand() * 0.041, rand(), 1);
    }
  }
}

/** 同一株树绕竖轴旋转，枝条与可选的记忆保持相对位置。花瓣只形成笔触。 */
export function floweringTree(u: Uniforms, tips: Vector3[], stars: MemoryMap['stars']) {
  const body = new Surface(),
    bloom = new Bloom(),
    rand = createRandom(112415);

  const count = tips.length;
  const unique = count === 1;
  const trunk = unique
    ? arch([-0.065, shoreline - 0.015, 0], [0.314, -0.893, -0.05], [-0.357, -0.178, 0.13], tips[0].toArray())
    : arch([-0.135, shoreline - 0.045, 0], [0.536, -1.067, -0.185], [-0.674, -0.281, 0.158], [0.097, 0.734, -0.073]);
  const radius = (s: number) =>
    unique
      ? 0.021 + 0.026 * (1 - s) ** 1.2 + 0.061 * (1 - s) ** 10
      : 0.002 + 0.138 * (1 - s) ** 1.28 + 0.145 * (1 - s) ** 12;
  body.tube(48, 16, trunk, radius, 0, 0);
  // 分叉从不同高度生长，留出主干中段的负形。细光丝随树干的弯曲向上延伸。
  for (let i = 0; i < 8; i++) {
    const phi = (TAU * i) / 8;
    const strand = (s: number): XYZ => {
      const [x, y, z] = trunk(s);
      const a = phi + s * 4.91 + Math.sin(s * 7.55 + phi) * 0.35;
      const r = radius(s) * 1.02;
      return [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
    };
    body.tube(36, 6, strand, (t) => 0.003 + 0.022 * (1 - t) ** 1.93, 0, 0);
    body.tube(
      32,
      4,
      (t) => {
        const [x, y, z] = strand(t);
        return [x + 0.012 * Math.cos(phi + t * 5.3), y, z + 0.012 * Math.sin(phi + t * 5.3)];
      },
      (t) => 0.0025 + 0.0056 * (1 - t),
      0,
      1,
    );
  }
  const island = (a: number, r: number): XYZ => {
    const edge = 0.86 + 0.085 * Math.sin(7 * a) + 0.061 * Math.sin(13 * a);
    return [
      Math.cos(a) * r * edge - 0.03,
      shoreline + 0.099 * (1 - r * r) + 0.017 * Math.cos(9 * a + r * 15) * r - 0.015,
      r * edge * 0.67 * Math.sin(a),
    ];
  };
  body.patch(86, 8, (s, t) => island(TAU * s, t), 0, 2, true);
  for (let i = 0; i < 88; i++) {
    const a = rand() * TAU,
      r = Math.sqrt(rand()) * 0.95;
    const [x, y, z] = island(a, r);
    const h = 0.005 + rand() * 0.014;
    body.turn(x, z, 10, 5, (t) => [h * 2.2 * Math.sin(Math.PI * t), y + h * (2 * t - 1)], 0, 2);
    if (i % 3 === 0) bloom.add([x, y + h, z], 0x84efff, h * 1.47, rand(), 1);
    const stem = 0.018 + 0.093 * rand() ** 2;
    for (let j = 0; j < 7; j++) {
      const l = stem * (0.33 + rand());
      const dir = rand() * TAU;
      body.patch(
        1,
        3,
        (s, t) => [
          x + l * Math.cos(dir) * t * t + (s - 0.5) * 0.014 * (1 - t),
          y + l * t,
          z + 0.3 * l * t * Math.sin(dir),
        ],
        0,
        0,
      );
    }
  }
  // 树枝按创建时间从下往上长，每个枝端只承托一条真实记忆。日期与关联分别由星点标签、金线表示。
  const buds = new Surface(),
    petals = new Surface();
  const sparse = count <= 10;
  function branch(end: Vector3, index: number) {
    const height = (end.y + 0.81) / 2.45;
    const month = localDate(stars[index].date).month;
    const season = Math.floor((month % 12) / 3);
    const colorPair = [
      [0x83d9ff, 0x738cec],
      [0x71d5ce, 0xb4acff],
      [0x5ac9d5, 0x8de8bc],
      [0xd199bc, 0xffc484],
    ][season];
    if (count <= 32) {
      const diameter = unique ? 1.081 : count === 2 ? 0.521 : count <= 5 ? 0.39 : sparse ? 0.266 : 0.154;
      openFlower(petals, body, bloom, end, diameter, unique, colorPair[0]);
    }
    if (unique) {
      sapling(buds, body, bloom, trunk);
      return;
    }
    const a = Math.atan2(end.z, end.x);
    const s = count === 2 ? 0.326 : 0.09 + 0.738 * height;
    const base = trunk(s);
    const spread = Math.hypot(end.x, end.z);
    const bend = 0.212 * Math.cos(index * 2.13);
    const path = arch(
      base,
      [base[0] + end.x * 0.247 + bend, base[1] + 0.49, base[2] + end.z * 0.329],
      [end.x * 1.07 - bend, end.y - 0.138 - 0.282 * spread, end.z * 0.931],
      end.toArray(),
    );
    const weight = sparse ? 0.039 + 0.028 * (1 - height) : Math.max(0.004, 0.101 / Math.sqrt(count));
    const thickness = (t: number) => 0.0015 + weight * (1 - t) ** 1.21;
    body.tube(26, sparse ? 10 : 6, path, thickness, 0, 0);
    body.tube(
      21,
      5,
      (t) => {
        const [x, y, z] = path(t);
        return [x, y + thickness(t) * 0.87, z];
      },
      (t) => 0.0015 + 0.0028 * (1 - t),
      0,
      1,
    );
    const twigs = count === 2 ? 18 : sparse ? 17 : Math.max(1, Math.floor(149 / count));
    for (let j = 0; j < twigs; j++) {
      // 大图中每条分支只有少量叶簇，分布到外缘，避免中心堆亮而枝梢空白。
      const position = (j + rand() * 0.46) / twigs;
      const t = sparse ? 0.254 + position * 0.653 : twigs === 1 ? 0.64 + position * 0.65 : 0.4 + position * 0.56;
      const p = path(t),
        side = j % 2 ? 1 : -1;
      const q = a + side * (0.53 + rand() * 2.18);
      const r = (count === 2 ? 0.805 : sparse ? 0.498 : 0.352) * (0.46 + 0.68 * rand()) * (1 - 0.48 * t * t);
      const x = r * Math.cos(q),
        z = r * Math.sin(q);
      const rise = (0.21 + rand() * 0.94) * r;
      const twig = arch(
        p,
        [p[0] + x * 0.42, p[1] + rise * 0.33, p[2] + z * 0.46],
        [p[0] + x * 0.83, p[1] + rise * 0.5, p[2] + z * 0.77],
        [p[0] + x, p[1] + rise, p[2] + z],
      );
      body.tube(10, 5, twig, (t) => (count === 2 ? 0.017 : 0.0108) * (1 - t) + 0.0011, 0, 0);
      // 柳叶使用细长的双曲线叶面，着色集中在中脉和叶尖，留出能读到节点的空隙。
      for (let k = 0; k < 8; k++) {
        const f = 0.29 + k * 0.099;
        const origin = twig(f);
        const lean = q + (k % 2 ? -0.82 : 0.82);
        const len = (0.47 + rand() * 0.61) * Math.min(r, 0.41) * 0.655;
        const loft = (0.32 + rand() * 0.82) * len;
        const tilt = (rand() - 0.5) * 1.64;
        buds.patch(
          2,
          5,
          (side, t) => {
            const half = (2 * side - 1) * len * 0.214 * Math.sin(Math.PI * t) ** 0.84;
            return [
              origin[0] + Math.cos(lean) * len * t - Math.sin(lean) * half,
              origin[1] + t * loft + len * 0.28 * Math.sin(t * Math.PI) + half * tilt,
              origin[2] + Math.sin(lean) * len * t + Math.cos(lean) * half,
            ];
          },
          k % 3 === 0 ? 0x6e96d7 : 0x428795,
          0,
        );
      }
      const center = twig(1);
      const hue = colorPair[j % 2];
      bloom.add(center, hue, r * 1.7, rand(), 0);
      // 一条垂穗附在真实枝尖上，颜色来自该记忆创建的季节。
      const hang = (sparse ? 0.39 : 0.27) * (0.24 + rand() ** 1.68);
      const drops = j % 3 === 0 ? 27 : 0;
      for (let k = 0; k < 36 + drops; k++) {
        const a = rand() * TAU,
          rad = rand() ** 0.71 * Math.min(r, 0.5) * 0.65;
        const fall = k < drops ? (hang * k) / drops : 0;
        const px = center[0] + (fall > 0 ? 0.23 * fall * fall + 0.013 * Math.sin(k * 2) : rad * Math.cos(a));
        const pz = center[2] + (fall > 0 ? 0 : rad * Math.sin(a));
        const py = center[1] + (fall > 0 ? 0 : rand() * 0.149 - rad * 0.21) - fall;
        const size = fall > 0 ? 0.021 + 0.016 * rand() : 0.018 + rand() ** 2 * 0.056;
        bloom.add([px, py, pz], hue, size, rand(), 1);
        if (k === 1 && j % 3 === 0) bloom.add([px, py, pz], hue, 0.033 + rand() * 0.032, rand(), 2);
      }
    }
  }
  tips.forEach(branch);
  const leaf = new Mesh(
    buds.geometry(),
    new ShaderMaterial({
      uniforms: { ...u },
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      vertexShader: `
      uniform float uTime;
      attribute vec3 tint;
      varying vec3 ink;
      varying vec2 st;
      void main(){
        st=uv;
        vec3 p=position;
        float sway=sin(uTime*.62+position.x*3.6+position.z*3.2);
        p.x+=.021*sway*uv.y;
        p.y+=.006*sway*uv.y;
        ink=tint*(.73+.23*abs((normalMatrix*normal).y));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      varying vec3 ink;
      varying vec2 st;
      void main(){
        float seam=exp(-abs(st.x-.5)*18.);
        float light=.24+.51*st.y+.18*seam;
        gl_FragColor=vec4(ink*light+.084*seam,.79);
      }`,
    }),
  );
  const model = new Group();
  model.add(wood(u, body), leaf, bloom.build(u, count));
  if (count <= 32) model.add(corollas(u, petals));
  return model;
}

/** 水面只采样同帧的镜像。近处横波拉散反光，远处在雾中隐去。 */
export function nightLake(u: Uniforms, mirror: Texture) {
  const lake = new Mesh(
    new PlaneGeometry(42, 35),
    new ShaderMaterial({
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      uniforms: { ...u, mirror: { value: mirror } },
      vertexShader: `
      varying vec4 screen;
      varying vec2 p;
      void main(){
        p=position.xy;
        screen=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_Position=screen;
      }`,
      fragmentShader: `
      uniform float uTime,uStory,uAspect;
      uniform sampler2D mirror;
      varying vec4 screen;
      varying vec2 p;
      ${grain}
      void main(){
        float r=length(p);
        vec2 q=screen.xy/screen.w*.5+.5;
        float swell=noise(vec2(p.x*.98,p.y*5.8)+uTime*.16);
        float chop=noise(p*vec2(4.8,40.)+swell*1.3-uTime*.344);
        float wave=sin(29.*r-uTime*1.43+swell*2.)*.5+.5;
        vec2 offset=vec2(.022*(chop-.5),.046*(swell*.52+chop*.48-.51)+.003*wave)*min(1.,r*.91);
        vec3 reflected=texture2D(mirror,q+offset).rgb;
        vec3 col=mix(vec3(.013,.044,.113),vec3(.087,.234,.32),.29*swell+.18*chop);
        col+=vec3(.08,.21,.28)*smoothstep(-1.,5.,p.y);
        col+=reflected*(.28+.4*chop);
        float sparkle=pow(max(0.,chop),5.);
        col+=vec3(.17,.41,.64)*sparkle*exp(-abs(p.x)*.65);
        float shine=exp(-abs(p.x-.61*swell+.26)*1.87);
        col+=vec3(.99,.69,.32)*shine*(.14+.53*chop*chop)*exp(-r*.8);
        col+=vec3(.18,.49,.55)*smoothstep(.87,1.,wave)*(.21+.46*chop)*exp(-r*1.12);
        col*=smoothstep(.0,.245,q.y)*.97;
        float tide=smoothstep(15.46,15.94,uStory)*(1.-smoothstep(16.22,16.92,uStory));
        gl_FragColor=vec4(col,(1.-smoothstep(2.,10.,r))*tide);
      }`,
    }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = shoreline;
  lake.renderOrder = -4;
  return lake;
}
