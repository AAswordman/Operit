import { DoubleSide, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { createRandom } from '../sketch/random.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import { TAU } from './path.ts';
import { grain } from './sky.ts';
import { Surface } from './surface.ts';

const ground = -2.178;
function bend(a: XYZ, b: XYZ, c: XYZ, d: XYZ) {
  return (t: number): XYZ => {
    const u = 1 - t;
    const value = (i: number) => u * u * u * a[i] + 3 * t * u * (u * b[i] + t * c[i]) + t ** 3 * d[i];
    return [value(0), value(1), value(2)];
  };
}

function treeMaterial(u: Uniforms) {
  return new ShaderMaterial({
    uniforms: { ...u },
    side: DoubleSide,
    vertexShader: `
      uniform float uTime;
      attribute float finish;
      attribute vec3 tint;
      varying vec3 ink, p, n, view;
      varying vec2 st;
      varying float kind;
      void main(){
        p=position;
        st=uv;
        kind=finish;
        ink=tint;
        if(finish>1.5){
          float gust=.83*uTime+6.7*p.x+3.4*p.z;
          p.xy+=vec2(.018*sin(gust)+.011*cos(gust*.55),.012*sin(gust*1.57))*st.y;
        }
        n=normalMatrix*normal;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        view=-eye.xyz;
        gl_Position=projectionMatrix*eye;
      }`,
    fragmentShader: `
      varying vec3 ink,p,n,view;
      varying vec2 st;
      varying float kind;
      ${grain}
      void main(){
        vec3 N=normalize(n),V=normalize(view);
        if(dot(N,V)<0.)N=-N;
        float side=1.-clamp(dot(N,V),0.,1.);
        float sun=max(0.,dot(N,normalize(vec3(.37,.86,.36))));
        float back=max(0.,dot(N,normalize(vec3(-.49,.42,-.64))));
        float glow=exp(-1.05*length(p-vec3(0.,-.08,.51)));
        vec3 col;
        if(kind<1.5){
          vec2 bark=st*vec2(20.,5.7);
          float twist=sin(st.y*10.4)*.073;
          float grooves=noise(bark+vec2(twist,0.));
          float hairline=noise(bark*vec2(2.4,.57));
          float highlight=pow(max(0.,dot(reflect(-V,N),normalize(vec3(.66,.69,-.32)))),5.);
          float shade=.61+.26*grooves+.28*hairline;
          col=ink*(.29+.67*sun+.28*glow)*shade;
          col+=vec3(.086,.205,.25)*(.84*pow(side,1.6)+back);
          col+=vec3(.96,.57,.221)*(.43*highlight+.33*glow+.21*pow(side,4.));
          if(kind>.5)col+=vec3(.43,.19,.035)*(.69+.21*sun);
          col*=.48+.52*smoothstep(-2.25,-1.81,p.y);
        }else{
          float ridge=1.-smoothstep(.013,.076+fwidth(st.x),abs(st.x-.5));
          float edge=pow(abs(2.*st.x-1.),3.3);
          float tip=st.y;
          float amber=smoothstep(.28,1.25,p.y);
          float vein=abs(fract(st.y*5.-.91*abs(st.x-.5))-.5);
          float trace=(1.-smoothstep(.01,.084+fwidth(vein),vein))*.12;
          float lum=.29+.48*sun+.19*tip+.17*back;
          col=ink*lum+vec3(.18,.28,.28)*(.22*ridge+trace+.35*side*side);
          col+=vec3(.58,.28,.063)*(.28*edge+.38*glow+.26*tip*amber);
          col+=ink*pow(max(0.,dot(reflect(-V,N),normalize(vec3(.53,.68,.47)))),8.)*.77;
          col*=.58+.24*smoothstep(-.88,.76,p.z);
        }
        gl_FragColor=vec4(col,1.);
      }`,
  });
}

/** 树干、气根与叶簇只画植物轮廓。记忆星和真实关联由上层独立投影，装饰枝叶不写入图。 */
export function gildedTree(u: Uniforms) {
  const shape = new Surface();
  const fireflies = new Dust();
  const rand = createRandom(59079);
  const trunk = bend([-0.068, ground - 0.09, 0], [0.58, -1.41, -0.13], [-0.71, -0.59, 0.238], [0.15, 0.46, -0.07]);
  const thickness = (t: number) => 0.019 + 0.163 * (1 - t) ** 0.79 + 0.17 * (1 - t) ** 11;
  shape.tube(41, 22, trunk, thickness, 0xa7602f, 0);

  // 扶根从水面逐渐抬起，表皮的金线沿同一根干螺旋向上。
  for (let i = 0; i < 15; i++) {
    const a = (i * TAU) / 15 + 0.21 * rand();
    const length = 0.48 + rand() * 0.68;
    const at = (r: number, y: number, q: number): XYZ => [r * Math.cos(a + q), y, r * Math.sin(a + q)];
    const reach = 0.12 + rand() * 0.17;
    const root = bend(
      at(length, ground - 0.104, -0.41),
      at(length * 0.73, ground + 0.086, -0.13),
      at(0.31, ground - 0.054, 0.11),
      trunk(reach),
    );
    shape.tube(14, 8, root, (t) => 0.004 + t ** 1.3 * (0.068 + 0.049 * reach), 0xb06d32, 0);
    for (const dir of [-1, 1]) {
      const fork = bend(
        root(0.48),
        root(0.31),
        at(0.65 * length, ground + 0.068, 0.28 * dir),
        at(0.92 * length, ground - 0.031, 0.44 * dir),
      );
      shape.tube(10, 6, fork, (t) => 0.021 * (1 - t) + 0.002, 0xb58048, 0);
    }
    const start = trunk(reach);
    const theta = Math.atan2(root(0.93)[2] - start[2], root(0.93)[0] - start[0]);
    const bark = (s: number, r: number): XYZ => {
      const t = s * (0.84 - reach) + reach;
      const p = trunk(t);
      const a = theta + 3.72 * s + 0.29 * Math.sin(s * 8.3 + i);
      const radius = thickness(t) * r;
      return [p[0] + Math.cos(a) * radius, p[1], p[2] + Math.sin(a) * radius];
    };
    shape.tube(
      26,
      6,
      (t) => bark(t, 0.927),
      (t) => 0.004 + 0.021 * (1 - t),
      0xbc7339,
      0,
    );
    if (i % 2 === 1)
      shape.tube(
        24,
        5,
        (t) => bark(t, 1.049),
        (t) => 0.0014 + 0.0031 * (1 - t),
        0xffcf76,
        1,
      );
  }
  const leaf = (p: XYZ, q: number, h: number, tilt: number, tint: number) => {
    const ca = Math.cos(q),
      sa = Math.sin(q);
    const width = h * (0.168 + 0.128 * rand());
    const lift = 0.13 + 0.61 * rand();
    shape.patch(
      2,
      5,
      (s, t) => {
        const w = (s - 0.5) * 2 * width * (0.06 + 0.94 * Math.sin(t * Math.PI) ** 0.82);
        const blade = t * h;
        const curl = (0.19 * Math.sin(Math.PI * t) - (0.26 * Math.abs(w)) / h) * h;
        return [
          p[0] + blade * ca - w * sa * Math.cos(tilt),
          p[1] + blade * lift + curl + w * Math.sin(tilt),
          p[2] + blade * sa + w * ca * Math.cos(tilt),
        ];
      },
      tint,
      2,
    );
  };
  const teal = [0x206472, 0x23948d, 0x1b626c, 0x45afaa, 0x256c80];
  const autumn = [0xe8a43b, 0xf3c158, 0xb45127, 0xe47a2b];
  // 枝条分三阶，末端留出透光的空隙。沿方位角错开主枝，侧面转过来也有完整树冠。
  for (let i = 0; i < 17; i++) {
    const a = 2.39996 * i + 0.22;
    const h = i / 16;
    const reach = 0.91 + (0.51 + 0.17 * rand()) * Math.sin((0.36 + 0.71 * h) * Math.PI);
    const top = -0.33 + 1.29 * h + 0.118 * rand();
    const out = (r: number, y: number, turn: number): XYZ => [
      reach * r * Math.cos(a + turn),
      y,
      reach * r * Math.sin(a + turn),
    ];
    const start = trunk(0.34 + 0.43 * h);
    const branch = bend(start, out(0.38, start[1] + 0.47, 0.41), out(0.64, top - 0.44, -0.37), out(1, top, 0.09));
    const taper = 0.083 - 0.045 * h;
    shape.tube(19, 9, branch, (t) => 0.0034 + taper * (1 - t) ** 1.41, 0xb16631, 0);
    const vein = (t: number): XYZ => {
      const [x, y, z] = branch(t);
      return [x, y + taper * (1 - t) ** 1.41 * 0.94, z];
    };
    shape.tube(16, 5, vein, (t) => 0.0013 + 0.004 * (1 - t), 0xfec864, 1);
    for (let j = 0; j < 6; j++) {
      const side = j % 2 ? 1 : -1;
      const where = 0.28 + 0.112 * j;
      const p = branch(where);
      const dir = a + side * (0.44 + rand() * 0.87);
      const r = 0.16 + rand() * 0.24;
      const height = 0.19 + rand() * 0.41;
      const off = (r1: number, r2: number, q: number): XYZ => [
        p[0] + Math.cos(dir + q) * r * r1,
        p[1] + height * r2,
        p[2] + Math.sin(dir + q) * r * r1,
      ];
      const twig = bend(p, off(0.27, 0.16, 0.37), off(0.39, 0.82, -0.37), off(1, 1, 0.16));
      shape.tube(9, 6, twig, (t) => 0.002 + 0.015 * (1 - t), 0xce904b, 0);
      for (let k = 0; k < 3; k++) {
        const origin = twig(0.42 + k * 0.18);
        const angle = dir + (k - 1) * 0.96;
        const away = 0.128 + 0.113 * rand();
        const tip: XYZ = [
          origin[0] + Math.cos(angle) * away,
          origin[1] + rand() * 0.159,
          origin[2] + Math.sin(angle) * away,
        ];
        const stem = bend(origin, [origin[0], origin[1] + 0.074, origin[2]], tip, [tip[0], tip[1] + 0.079, tip[2]]);
        shape.tube(5, 4, stem, (t) => 0.0067 - 0.0054 * t, 0xe09448, 1);
        const hue = rand() > 0.35 + h * 0.18 ? teal : autumn;
        for (let n = 0; n < 5; n++) {
          const q = angle + (n % 2 ? 1 : -1) * (0.42 + rand() * 1.17);
          leaf(
            stem(0.22 + n * 0.18),
            q,
            0.089 + rand() * 0.118,
            (rand() - 0.5) * 2.81,
            hue[Math.floor(hue.length * rand())],
          );
        }
      }
      const tip = twig(1);
      for (let j = 0; j < 6; j++) {
        fireflies.push(
          tip[0] + (rand() - 0.5) * 0.56,
          tip[1] + 0.41 * (rand() - 0.5),
          tip[2] + (rand() - 0.5) * 0.59,
          j % 3 === 0 ? 0x66ecd0 : 0xffba5d,
          0.017 + rand() ** 2 * 0.099,
          rand(),
        );
      }
    }
  }
  return { wood: new Mesh(shape.geometry(), treeMaterial(u)), fireflies };
}

export function spring(u: Uniforms) {
  const surface = new Mesh(
    new PlaneGeometry(9.4, 9.4),
    new ShaderMaterial({
      uniforms: { ...u },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      uniform float uTime;
      varying vec2 p;
      ${grain}
      void main(){
        float a=atan(p.y,p.x);
        float d=length(p);
        float ripple=noise(vec2(12.,71.)*p+vec2(.5,-.17)*uTime);
        float low=noise(p*vec2(2.,11.)+uTime*.068);
        float wave=d+.014*ripple+.032*low+.013*cos(4.*a+d+uTime*.27);
        float glint=abs(sin(wave*12.8-uTime*.85));
        float circles=(1.-smoothstep(.0,.13+fwidth(glint)*.79,glint))*(.29+.71*ripple);
        float reflected=exp(-abs(p.x+.32*low-.141)*3.3)*smoothstep(.0,.61,-p.y);
        vec3 col=mix(vec3(.026,.076,.117),vec3(.065,.303,.337),.24+.6*low);
        col+=vec3(.92,.52,.16)*(.8*ripple+.11)*reflected;
        col+=vec3(.24,.52,.5)*circles*(.24+.44*low);
        col+=vec3(.83,.39,.104)*exp(-abs(d-.48)*4.)*.38;
        float opacity=.95*(1.-smoothstep(.58,4.36,d));
        gl_FragColor=vec4(col,opacity);
      }`,
    }),
  );
  surface.position.y = ground;
  surface.rotation.x = -Math.PI / 2;
  surface.renderOrder = -1;
  return surface;
}
