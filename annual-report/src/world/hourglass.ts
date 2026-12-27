import {
  BackSide,
  DoubleSide,
  FramebufferTexture,
  Group,
  LinearFilter,
  Matrix4,
  Mesh,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three';
import { createRandom } from '../sketch/random.ts';
import {
  metalObject,
  brass,
  gilt,
  blued,
  burnt,
  polished,
  enamel,
  knurled,
  dark,
  gem,
  studio,
  engraved,
  guilloche,
} from './metal.ts';
import { Dust, type Uniforms } from './parts.ts';
import { clamp, lerp, phase, TAU } from './path.ts';
import { grain } from './sky.ts';
import { Surface } from './surface.ts';

const toe = 1.55,
  neck = 0.026,
  repose = 0.57;
const bowl = (y: number) => 0.045 + 1.046 * Math.sin((Math.sqrt(y * y + 0.0049) - 0.07) * 1.246);
const waist = `
  float radius(float y){return .045+1.046*sin((sqrt(y*y+.0049)-.07)*1.246);}
`;

/** 轴对称玻璃内壁的截面积沿高度积分。上下两仓查同一张表，省掉体积公式中共有的 π。 */
function sandMeasure() {
  const n = 512;
  const height = (i: number) => lerp(neck, toe, i / n);
  const step = (toe - neck) / n;
  const cdf = new Float64Array(n + 1);
  for (let i = 1; i <= n; i++) cdf[i] = cdf[i - 1] + step * 0.5 * (bowl(height(i - 1)) ** 2 + bowl(height(i)) ** 2);
  const available = cdf[442];
  const bottom = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) bottom[i] = cdf[n] - cdf[n - i] + (repose * bowl(height(n - i)) ** 3) / 3;
  function locate(table: Float64Array, volume: number) {
    let a = 0,
      b = n;
    while (b > a + 1) {
      const m = (a + b) >> 1;
      if (table[m] < volume) a = m;
      else b = m;
    }
    return a + clamp((volume - table[a]) / (table[b] - table[a]), 0, 1);
  }
  const upper = { value: 0 },
    foot = { value: 0 },
    span = { value: 0 },
    heap = { value: 0 };
  let last = -1;
  return {
    uniforms: { upper, foot, span, heap },
    pour(fraction: number) {
      if (last === fraction) return;
      last = fraction;
      const v = available * fraction;
      upper.value = height(locate(cdf, available - v));
      // 砂堆接触玻璃前保持自然坡角。抵达内壁后，上升的是接触圆和整片堆面。
      if (v <= bottom[0]) {
        foot.value = -toe;
        span.value = Math.cbrt((3 * v) / repose);
      } else {
        foot.value = -height(n - locate(bottom, v));
        span.value = bowl(foot.value);
      }
      heap.value = foot.value + span.value * repose;
    },
  };
}

// 前推时镜头能俯视顶盖。车花的同心刻槽、嵌金星芒和中央宝石在同一个转台上。
function rosette(body: Surface) {
  const y = 1.894;
  const wire = (r: number, h: number, thickness: number, ink: number) => {
    body.turn(
      0,
      0,
      128,
      8,
      (t) => [r + thickness * Math.cos(TAU * t), y + h + thickness * Math.sin(TAU * t)],
      ink,
      polished,
    );
  };
  body.turn(0, 0, 144, 1, (t) => [1.092 - 0.119 * t, y + 0.005], 0xa9612b, engraved);
  body.turn(0, 0, 144, 1, (t) => [0.954 - 0.74 * t, y + 0.004], 0x09435a, guilloche);
  for (const r of [0.214, 0.288, 0.826, 0.952, 0.974, 1.095]) wire(r, 0.011, 0.009, gilt);
  for (let i = 0; i < 16; i++) {
    const a = (i * TAU) / 16;
    const long = i % 2 === 0;
    const path = (t: number, s: number) => {
      const r = 0.18 + t * (long ? 0.735 : 0.478);
      const w = 0.133 * Math.sin(Math.PI * Math.pow(t, 0.69)) * (1 - t * 0.55);
      const q = a + 0.103 * Math.sin(Math.PI * t) + s * w;
      return { x: r * Math.cos(q), z: r * Math.sin(q) };
    };
    body.patch(
      8,
      13,
      (s, t) => {
        const q = path(t, 2 * s - 1);
        return [q.x, y + 0.013 + 0.039 * Math.sin(s * Math.PI) * (1 - t), q.z];
      },
      long ? 0xce9248 : 0x297887,
      long ? polished : enamel,
    );
    for (const side of [-1, 1])
      body.tube(
        13,
        5,
        (t) => {
          const q = path(t, side);
          return [q.x, y + 0.016, q.z];
        },
        () => 0.0068,
        gilt,
        polished,
      );
    const q = path(1, 0);
    body.turn(
      q.x,
      q.z,
      12,
      5,
      (t) => [0.022 * Math.sin(t * Math.PI), y + 0.034 * t],
      long ? gilt : 0x5adacb,
      long ? polished : gem,
    );
  }
  body.turn(0, 0, 72, 4, (t) => [0.224 - 0.053 * t, y + 0.096 * t], brass, knurled);
  body.turn(
    0,
    0,
    72,
    14,
    (t) => [0.168 * Math.cos(t * 1.57079), y + 0.076 + 0.111 * Math.sin(t * 1.57079)],
    0x0d8b9e,
    gem,
  );
  wire(0.174, 0.093, 0.018, gilt);
}

function casting(u: Uniforms) {
  const body = new Surface();
  for (const sign of [-1, 1]) {
    const base = (r: number, rr: number, y: number, dy: number, tint: number, mat: number) => {
      body.turn(0, 0, 128, 1, (t) => [lerp(r, rr, t), sign * (y + t * dy)], tint, mat);
    };
    base(0.001, 1.055, 1.553, 0, 0x674535, dark);
    base(1.055, 1.134, 1.55, 0.031, brass, polished);
    base(1.134, 1.31, 1.581, 0, blued, enamel);
    base(1.31, 1.361, 1.581, 0.048, gilt, polished);
    base(1.361, 1.347, 1.629, 0.046, burnt, knurled);
    base(1.347, 1.29, 1.675, 0.017, brass, polished);
    base(1.29, 1.29, 1.692, 0.084, blued, enamel);
    base(1.29, 1.347, 1.776, 0.029, gilt, polished);
    base(1.347, 1.347, 1.805, 0.045, brass, knurled);
    base(1.347, 1.243, 1.85, 0.044, gilt, polished);
    base(1.243, 0.001, 1.894, 0, 0x22404d, enamel);
    for (const [r, y, h] of [
      [1.061, 1.54, 0.029],
      [1.355, 1.671, 0.015],
      [1.288, 1.735, 0.008],
      [1.344, 1.821, 0.019],
      [1.156, 1.89, 0.014],
    ]) {
      body.turn(0, 0, 120, 9, (t) => [r + h * Math.cos(t * TAU), sign * (y + h * Math.sin(t * TAU))], gilt, polished);
    }
    // 黑珐琅带上镶入点金和菱形铆饰。
    for (let i = 0; i < 48; i++) {
      const a = (i * TAU) / 48;
      const jewel = i % 6 === 0;
      const r = jewel ? 0.039 : 0.016;
      body.turn(
        1.29 * Math.cos(a),
        1.29 * Math.sin(a),
        9,
        4,
        (t) => [r * Math.sin(t * Math.PI), sign * 1.734 + (2 * t - 1) * r],
        jewel ? 0x08979d : gilt,
        jewel ? gem : polished,
      );
    }
  }
  rosette(body);
  for (const a of [0.115, Math.PI - 0.115, -Math.PI * 0.637]) {
    const x = 1.227 * Math.cos(a),
      z = 1.227 * Math.sin(a);
    body.turn(x, z, 24, 14, (t) => [0.036 + 0.024 * (2 * t - 1) ** 2, 2.19 * (t - 0.5)], brass, polished);
    for (let i = 0; i < 6; i++) {
      body.tube(
        14,
        5,
        (t) => {
          const ang = (TAU * i) / 6 + t * 1.19;
          const r = 0.036 + 0.024 * (2 * t - 1) ** 2;
          return [x + r * Math.cos(ang), 2.08 * (t - 0.5), z + r * Math.sin(ang)];
        },
        () => 0.0059,
        gilt,
        polished,
      );
    }
    for (const sign of [-1, 1]) {
      const lathe = (y: number, h: number, r: number, dr: number, bulge: number, tint: number, material: number) => {
        body.turn(x, z, 24, 6, (t) => [r + t * dr + bulge * Math.sin(t * Math.PI), sign * (y + t * h)], tint, material);
      };
      lathe(1.034, 0.084, 0.055, 0.022, 0.024, gilt, polished);
      lathe(1.118, 0.212, 0.077, -0.002, 0.026, blued, enamel);
      lathe(1.33, 0.065, 0.079, 0.019, 0.031, brass, polished);
      lathe(1.395, 0.15, 0.098, 0.036, -0.047, gilt, polished);
      lathe(1.545, 0.039, 0.134, 0, 0.008, brass, polished);
      for (const y of [1.097, 1.168, 1.285, 1.337, 1.42]) lathe(y, 0.023, 0.092, 0.001, 0.015, gilt, polished);
    }
  }
  return metalObject(body, u);
}

const glassVertex = `
  varying vec3 facing,eye;
  varying vec2 st;
  void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    facing=normalMatrix*normal;
    eye=-p.xyz;
    st=uv;
    gl_Position=projectionMatrix*p;
  }`;
function vessel(u: Uniforms) {
  const crystal = (thickness: number) => {
    const lathe = new Surface();
    lathe.turn(
      0,
      0,
      112,
      120,
      (t) => {
        const y = (2 * t - 1) * 1.561;
        return [bowl(y) + thickness, y];
      },
      0xffffff,
      0,
    );
    return lathe.geometry();
  };
  const inner = new Mesh(
    crystal(0.009),
    new ShaderMaterial({
      side: BackSide,
      transparent: true,
      depthWrite: false,
      vertexShader: glassVertex,
      fragmentShader: `
      varying vec3 facing,eye;
      void main(){
        vec3 v=normalize(eye),n=normalize(facing);
        float edge=pow(1.-clamp(abs(dot(n,v)),0.,1.),2.);
        vec3 r=reflect(-v,n);
        float streak=pow(max(0.,1.-abs(r.x+r.y*.24+.42)),36.);
        gl_FragColor=vec4(mix(vec3(.23,.67,.73),vec3(1.,.74,.43),streak),.01+.49*edge+.31*streak);
      }`,
    }),
  );
  inner.renderOrder = 4;
  const size = new Vector2(1, 1),
    origin = new Vector2(),
    dims = new Vector2();
  const capture = () => {
    const tex = new FramebufferTexture(size.x, size.y);
    tex.minFilter = tex.magFilter = LinearFilter;
    return tex;
  };
  const screen = { value: capture() };
  const outer = new Mesh(
    crystal(0.042),
    new ShaderMaterial({
      uniforms: { ...u, screen, resolution: { value: size }, origin: { value: origin }, viewport: { value: dims } },
      transparent: true,
      depthWrite: false,
      vertexShader: glassVertex,
      fragmentShader: `
      uniform sampler2D screen;
      uniform vec2 resolution,origin,viewport;
      varying vec3 facing,eye;
      varying vec2 st;
      ${studio}
      void main(){
        vec3 v=normalize(eye),n=normalize(facing);
        float c=clamp(dot(v,n),0.,1.);
        float edge=pow(1.-c,3.2);
        vec3 r=reflect(-v,n);
        vec3 t=refract(-v,n,1./1.495);
        vec2 scale=vec2(viewport.y)/resolution;
        float path=.012+.026*pow(1.-c,1.2);
        vec2 uv=(gl_FragCoord.xy-origin)/resolution;
        vec2 shift=(t.xy+v.xy)*scale*path;
        // 在内壁之后、外壁之前取一次同帧颜色。折射包括后柱和流砂，近侧铜柱由深度挡住玻璃。
        vec3 light=vec3(texture2D(screen,uv+shift*1.043).r,
                        texture2D(screen,uv+shift).g,
                        texture2D(screen,uv+shift*.957).b);
        vec3 col=light*mix(vec3(.99,1.,1.),vec3(.36,.84,.91),.2+.35*edge);
        vec3 env=studioLight(r,.012);
        float narrow=stripLight(r.x+.18*r.y+.24*r.z+.31,.025,.024);
        env*=.57+.34*narrow;
        float bar=stripLight(r.x+r.y*.18+.67,.014,.031);
        float second=stripLight(r.x+r.y*.18+.758,.009,.011);
        float pool=stripLight(r.y+.78,.026,.061);
        float foot=pow(abs(st.y*2.-1.),13.);
        float caustic=(.277*bar+.105*second)*smoothstep(.02,.66,r.z)+.067*pool;
        col=mix(col,env*.91,.057+.46*edge);
        col+=vec3(.75,.96,1.)*(.24*edge+caustic);
        col+=vec3(.92,.47,.14)*foot*(.074+.33*env.g);
        col+=.189*env*env;
        col*=1.-.075*pow(1.-c,1.9);
        gl_FragColor=vec4(col,1.);
      }`,
    }),
  );
  outer.renderOrder = 5;
  const clip = new Matrix4();
  const corner = new Vector4();
  const bounds = new Vector4();
  const signs = [-1, 1];
  // 只拷贝包住玻璃和色散偏移的屏幕矩形。按四分之一屏分档，来回贴近分界线时不重复申请纹理。
  function extent(pixelSpan: number, screenLength: number, allocated: number) {
    if (pixelSpan <= allocated && allocated <= screenLength && pixelSpan > allocated - screenLength * 0.41)
      return allocated;
    const bins = clamp(Math.ceil((4 * pixelSpan) / screenLength), 1, 4);
    return Math.ceil(bins * screenLength * 0.25);
  }
  outer.onBeforeRender = (renderer, _scene, camera) => {
    renderer.getDrawingBufferSize(dims);
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(outer.matrixWorld);
    bounds.set(dims.x, dims.y, 0, 0);
    for (const x of signs)
      for (const y of signs)
        for (const z of signs) {
          corner.set(x * 1.14, y * 1.57, z * 1.14, 1).applyMatrix4(clip);
          if (corner.w <= 0) {
            // 近裁面进入包围盒时，投影在两侧趋于无穷，取它与画布的交集。
            bounds.set(0, 0, dims.x, dims.y);
            break;
          }
          const sx = (1 + corner.x / corner.w) * dims.x * 0.5,
            sy = (1 + corner.y / corner.w) * dims.y * 0.5;
          bounds.x = Math.min(bounds.x, sx);
          bounds.y = Math.min(bounds.y, sy);
          bounds.z = Math.max(bounds.z, sx);
          bounds.w = Math.max(bounds.w, sy);
        }
    const margin = dims.y * 0.043 + 2;
    const left = clamp(bounds.x - margin, 0, dims.x),
      right = clamp(bounds.z + margin, 0, dims.x);
    const bottom = clamp(bounds.y - margin, 0, dims.y),
      top = clamp(bounds.w + margin, 0, dims.y);
    const w = extent(right - left, dims.x, size.x),
      h = extent(top - bottom, dims.y, size.y);
    origin.set(
      clamp(Math.round((left + right - w) * 0.5), 0, dims.x - w),
      clamp(Math.round((bottom + top - h) * 0.5), 0, dims.y - h),
    );
    if (w !== size.x || h !== size.y) {
      screen.value.dispose();
      size.set(w, h);
      screen.value = capture();
    }
    renderer.copyFramebufferToTexture(screen.value, origin);
  };
  return { inner, outer, dispose: () => screen.value.dispose() };
}

function sand(u: Uniforms, levels: ReturnType<typeof sandMeasure>['uniforms']) {
  const s = new Surface();
  // 上仓内侧、上仓水平面、下仓内侧和砂堆斜面共用四条圆周，不靠粒子密度模拟实心。
  for (let k = 0; k < 4; k++) {
    s.turn(0, 0, 96, k % 2 === 0 ? 46 : 24, (t) => [1, t], 0xffffff, k);
  }
  const surface = new Mesh(
    s.geometry(),
    new ShaderMaterial({
      uniforms: { ...u, ...levels },
      side: DoubleSide,
      vertexShader: `
      attribute float finish;
      uniform float upper,foot,span,heap;
      varying vec3 point;
      varying float kind;
      ${waist}
      void main(){
        float t=position.y,r,y;
        kind=finish;
        if(finish<.5){
          y=mix(.026,upper,t);r=radius(y);
        }else if(finish<1.5){
          r=radius(upper)*t;
          y=upper-.052*exp(-t*t*14.)*smoothstep(.06,.46,upper);
        }else if(finish<2.5){
          y=mix(-1.55,foot,t);r=radius(y);
        }else{
          r=span*t;y=mix(heap,foot,t);
        }
        point=vec3(position.x*r,y,position.z*r);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(point,1.);
      }`,
      fragmentShader: `
      uniform float upper,heap,uTime;
      varying vec3 point;
      varying float kind;
      ${grain}
      void main(){
        vec2 uv=point.xz+point.y*vec2(.64,-.87);
        vec3 cells=floor(point*253.);
        float grit=hash(cells.xz+cells.y*vec2(.193,1.241));
        float layer=noise(uv*vec2(5.,31.));
        float line=sin(point.y*81.+layer*2.+5.*point.x);
        vec3 normal=normalize(cross(dFdx(point),dFdy(point)));
        float key=clamp(.41+dot(normal,normalize(vec3(-.57,.67,.53)))*.45,.04,1.);
        float top=step(2.5,kind)+step(.5,kind)*(1.-step(1.5,kind));
        vec3 hue=mix(vec3(.64,.272,.076),vec3(1.,.72,.29),key);
        hue=mix(hue,vec3(1.,.765,.35),top*(.08+.41*key));
        float subtle=(layer-.5)*.083+line*.018;
        hue+=vec3(1.,.77,.34)*(subtle+(grit-.5)*.249);
        float sparkle=smoothstep(.963,.999,grit)*(.42+.41*sin(uTime*2.5+uv.x*889.));
        hue+=vec3(1.,.94,.71)*sparkle;
        hue+=vec3(.27,.155,.051)*exp(-9.*length(point.xz));
        hue*=1.-.44*exp(-abs(point.y+1.55)*6.6);
        hue+=vec3(.32,.19,.014)*exp(-abs(point.y-upper)*53.);
        float amber=smoothstep(.38,.98,length(point.xz));
        hue+=vec3(.17,.085,.023)*amber;
        gl_FragColor=vec4(hue,1.);
      }`,
    }),
  );
  surface.frustumCulled = false;
  const particles = new Dust();
  const rand = createRandom(78035);
  for (let i = 0; i < 774; i++) {
    const a = rand() * TAU,
      r = Math.sqrt(rand());
    particles.push(
      r * Math.cos(a),
      rand(),
      r * Math.sin(a),
      i % 5 === 0 ? 0xff902c : 0xffdf90,
      0.008 + 0.014 * rand(),
      rand(),
      i / 774,
    );
  }
  const motes = particles.build(
    u,
    `
    float age=fract(seed*17.+uTime*.82);
    float distanceToHeap=.043-heap;
    if(info.z<.63){
      p.y=.043-distanceToHeap*age*age;
      p.xz*=.015+.024*age;
      alpha*=.89;
    }else{
      float life=fract(age+seed*.5);
      p.xz*=.173*life;
      p.y=heap+sin(life*3.14159)*.066-length(p.xz)*.51;
      alpha*=1.-life;
    }
    alpha*=smoothstep(.026,.204,upper);
  `,
  );
  motes.material.vertexShader = 'uniform float upper,heap;\n' + motes.material.vertexShader;
  Object.assign(motes.material.uniforms, levels);
  motes.renderOrder = 2;
  return { surface, motes };
}

export function timepiece(u: Uniforms) {
  const group = new Group();
  const glass = vessel(u);
  const levels = sandMeasure();
  const { surface, motes } = sand(u, levels.uniforms);
  group.add(casting(u), surface, motes, glass.inner, glass.outer);
  group.position.set(0, 32.39, -210.6);
  return {
    group,
    dispose: glass.dispose,
    paint(t: number, time: number, amount: number) {
      levels.pour(phase(t, 14.56, 15.43));
      const wide = phase(u.uAspect.value, 0.78, 1.51) * (1 - phase(t, 15.12, 15.32));
      const tip = phase(t, 15.24, 15.393);
      const scale = amount * (0.94 + 0.38 * wide);
      group.scale.setScalar(scale);
      group.rotation.set(
        0.044 + 0.34 * tip,
        0.124 * Math.sin(0.29 * time) + 0.26 * (t - 15),
        0.044 * Math.sin((t - 15) * 3.7) - 0.097 * tip,
      );
      group.position.x = -0.147 * phase(t, 15.217, 15.413);
      group.position.y = 32.28 + 0.52 * wide;
      motes.material.uniforms.uSize.value = scale;
    },
  };
}
