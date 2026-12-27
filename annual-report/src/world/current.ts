import {
  AdditiveBlending,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  Group,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import type { TokenPeriod, UserReport } from '../data/types.ts';
import { peakHour } from '../story/numbers.ts';
import { Surface } from './surface.ts';
import { planet } from './planet.ts';
import { clockDial } from './dial.ts';
import { timeRanges } from './ranges.ts';
import { createRandom } from '../sketch/random.ts';
import { Dust, type Uniforms, type XYZ } from './parts.ts';
import { band, phase, TAU } from './path.ts';

const shades = [0x79d9ff, 0x80eac0, 0xffb45e];

const streamPath = `
  vec2 spine(float arm,float d){
    float a=arm*2.094395+d*.386;
    vec2 radial=vec2(cos(a),sin(a));
    return radial*(1.54+.63*sin(.46*d+arm*.24))+vec2(sin(d*.34)*.74,32.24+.4*cos(d*.56));
  }
  vec3 shade(float arm){
    return arm<.5?vec3(.32,.82,1.):arm<1.5?vec3(.34,1.,.68):vec3(1.,.58,.16);
  }
`;
function flowLight(u: Uniforms, weights: { value: Vector3 }) {
  const veil = new Surface();
  for (let arm = 0; arm < 3; arm++) {
    veil.patch(7, 208, (s, t) => [s - 0.5, t * 36, arm], 0xffffff, arm);
  }
  const light = new Mesh(
    veil.geometry(),
    new ShaderMaterial({
      uniforms: { ...u, weights },
      side: DoubleSide,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      vertexShader: `
      uniform vec3 weights;
      uniform float uTime;
      varying vec2 st;
      varying vec3 ink;
      varying float share,distanceAlong;
      ${streamPath}
      void main(){
        float arm=position.z;
        float d=position.y;
        share=arm<.5?weights.x:arm<1.5?weights.y:weights.z;
        vec2 mid=spine(arm,d);
        float angle=arm*2.094395+.58*d+.46*sin(d*.73+uTime*.32);
        vec2 side=vec2(cos(angle),sin(angle));
        mid+=position.x*(.54+.87*share)*side;
        mid+=position.x*position.x*.38*vec2(-side.y,side.x);
        ink=shade(arm);
        st=uv;
        vec4 view=modelViewMatrix*vec4(mid,-109.-d,1.);
        distanceAlong=-view.z;
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      uniform float uStory,uTime;
      varying vec2 st;
      varying vec3 ink;
      varying float share,distanceAlong;
      void main(){
        float tide=st.y*36.+uTime*.88;
        float x=st.x+.032*sin(2.62*tide+st.x*7.);
        float weft=.66+.19*sin(62.*x+tide*.4)+.12*sin(137.*x+2.6*tide);
        float line=pow(max(0.,.5+.5*cos(34.*x+.41*tide)),17.);
        float edge=pow(max(0.,sin(st.x*3.14159)),1.45);
        float life=smoothstep(7.93,8.86,uStory)*(1.-smoothstep(9.38,9.99,uStory));
        float fade=smoothstep(.0,.16,st.y)*(1.-smoothstep(.8,1.,st.y))*smoothstep(.52,3.,distanceAlong);
        gl_FragColor=vec4(ink,(.29*weft+.182*line)*edge*sqrt(share)*life*fade);
      }`,
    }),
  );
  light.frustumCulled = false;
  return light;
}

/** 一个点代表相同份额的已知用量，按输入内的缓存与输出分流。 */
export function tokenCurrent(scene: Scene, u: Uniforms, user: UserReport) {
  const total = user.tokens;
  const rand = createRandom(user.year + 879);
  const river = new Dust();
  const current = new Group();
  const markers: Vector3[] = [];
  const amount = { value: new Vector3() };
  const strands = 11520;
  const distribution = (period: TokenPeriod) => {
    const sum = period.input + period.output;
    const split = period.cacheRate !== null && !period.incomplete;
    const cached = split ? period.cachedInput : 0;
    if (sum === 0) amount.value.set(0, 0, 0);
    else amount.value.set((period.input - cached) / sum, cached / sum, period.output / sum);
  };
  distribution(total);
  for (let i = 0; i < strands; i++) {
    const r = rand() ** 1.5;
    const a = rand() * TAU;
    river.push(
      Math.cos(a) * r,
      Math.sin(a) * r,
      -109 - rand() * 36,
      0xffffff,
      0.032 + rand() ** 3 * 0.13,
      rand(),
      (i + 0.5) / strands,
    );
  }
  const sparks = river.build(
    u,
    `
    float s = info.z;
    float arm = s<weights.x ? 0. : (s<weights.x+weights.y?1.:2.);
    ink=shade(arm);
    float d = mod(-p.z-109.+uTime*.88,36.);
    p.xy*=.155+seed*.47;
    p.xy+=spine(arm,d);
    p.z=-109.-d;
    alpha*=smoothstep(0.,4.,d)*(1.-smoothstep(26.,36.,d));
    alpha*=step(.5,weights.x+weights.y+weights.z);
  `,
  );
  sparks.material.uniforms.weights = amount;
  sparks.material.vertexShader = 'uniform vec3 weights;\n' + streamPath + sparks.material.vertexShader;
  current.add(flowLight(u, amount), sparks);
  const models = user.tokens.topModels.filter((m) => m.tokens > 0);
  const spheres = new Group();
  const worlds: ReturnType<typeof planet>[] = [];
  const motes = new Dust();
  const centers: XYZ[] = [
    [0.01, 32.27, -144],
    [-1.035, 33.395, -143.72],
    [1.091, 31.412, -143.89],
  ];
  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    const center = centers[i];
    markers.push(new Vector3(...center));
    const radius = 0.93 * Math.sqrt(model.tokens / total.total);
    const globe = planet(u, center, radius, shades[i], i);
    spheres.add(globe.system);
    worlds.push(globe);
    for (let k = 0; k < 237; k++) {
      const angle = (k * TAU) / 237;
      motes.push(...globe.orbit(angle, radius * (1.213 + rand() * 0.31)), shades[i], 0.012 + rand() ** 2 * 0.064, rand());
    }
  }
  if (models.length) spheres.add(motes.build(u, 'alpha*=.5+.47*sin(seed*121.+uTime);'));
  scene.add(spheres, current);
  return {
    nearest(x: number, y: number, w: number, h: number, camera: PerspectiveCamera) {
      let at = -1;
      let best = Infinity;
      markers.forEach((v, i) => {
        const pin = spheres.localToWorld(v.clone()).project(camera);
        const d = Math.hypot((pin.x + 1) * w * 0.5 - x, (1 - pin.y) * h * 0.5 - y);
        const radius = 0.93 * Math.sqrt(models[i].tokens / total.total);
        const limit = 12 + (radius * h * camera.projectionMatrix.elements[5]) / (2 * Math.abs(camera.position.z - v.z));
        if (d < best && d < limit) {
          best = d;
          at = i;
        }
      });
      if (at >= 0)
        worlds.forEach(({ focus }, i) => {
          focus.value = i === at ? 1 : 0;
        });
      return at;
    },
    select(index: number) {
      distribution(total.monthDetails[index]);
    },
    reset() {
      distribution(total);
    },
    frame(t: number) {
      current.visible = t > 7.88 && t < 10.7 && total.total > 0;
      sparks.material.uniforms.uOpacity.value = band(t, 7.88, 8.64, 9.57, 10.52);
      spheres.visible = t > 9.27 && t < 10.63;
      if (spheres.visible) spheres.position.y = -6 * (1 - phase(t, 9.27, 9.83)) + 4.3 * phase(t, 10.11, 10.63);
    },
  };
}

/** 十二条月度山脉汇入昼夜刻度。 */
export function diary(scene: Scene, u: Uniforms, user: UserReport) {
  const mountain = timeRanges(u, user);
  const hours = user.hours.byHour;
  const peak = peakHour(hours).hour;
  const { dial, pointer, open } = clockDial(u, hours, peak);
  scene.add(mountain, dial);
  let selected = peak;
  return {
    get selected() {
      return selected;
    },
    choose(hour: number) {
      selected = hour;
      pointer.rotation.z = (-hour * TAU) / 24;
    },
    hourAt(x: number, y: number, w: number, h: number, camera: PerspectiveCamera) {
      const caster = new Raycaster();
      caster.setFromCamera(new Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
      const plane = new Plane(new Vector3(0, 0, 1), 0).applyMatrix4(dial.matrixWorld);
      const hit = caster.ray.intersectPlane(plane, new Vector3());
      if (hit === null) return null;
      const v = dial.worldToLocal(hit);
      if (v.length() > 2.26) return null;
      return v.length() < 0.52 ? peak : (Math.round((Math.atan2(v.x, v.y) * 24) / TAU) + 24) % 24;
    },
    frame(t: number) {
      mountain.visible = t > 10.18 && t < 11.94 && user.activity.activeDays > 0;
      mountain.position.y = -12 * (1 - phase(t, 10.18, 10.9)) - 7.1 * phase(t, 11.26, 11.95);
      dial.visible = hours[peak] > 0 && t > 11.33 && t < 12.77;
      dial.rotation.set(0.24 * (1 - phase(t, 11.5, 12)), 0, 0.86 * (1 - phase(t, 11.3, 12)));
      // 表针收起后把内孔对准航线，镜头从表心穿过，避免近裁面切到上沿。
      dial.position.y = 33.19 - 8.38 * (1 - phase(t, 11.13, 11.81)) + 0.51 * phase(t, 12.18, 12.53);
      dial.scale.setScalar(0.84 * phase(t, 11.33, 11.9));
      open(t);
    },
  };
}
