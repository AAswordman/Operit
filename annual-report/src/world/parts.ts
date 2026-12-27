import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  LineSegments,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';

export type XYZ = [number, number, number];
export type RGB = [number, number, number];
export const color = (hex: number, light = 1): RGB => [
  ((hex >> 16) / 255) * light,
  (((hex >> 8) & 255) / 255) * light,
  ((hex & 255) / 255) * light,
];

export function makeUniforms() {
  return {
    uStory: { value: 0 },
    uTime: { value: 0 },
    uPixels: { value: 1 },
    uFog: { value: new Vector3() },
    uAspect: { value: 1 },
    uGrove: { value: 0 },
    uLight: { value: document.documentElement.dataset.theme === 'light' ? 1 : 0 },
  };
}

export type Uniforms = ReturnType<typeof makeUniforms>;

const vertex = `
attribute vec3 tint;
varying vec3 vInk;
varying float vDepth;
void main(){
  vInk=tint;
  vec4 view=modelViewMatrix*vec4(position,1.);
  vDepth=-view.z;
  gl_Position=projectionMatrix*view;
}`;
const fragment = `
varying vec3 vInk;
varying float vDepth;
uniform vec3 uFog;
uniform float uOpacity;
uniform float farMist;
void main(){
  float mist=smoothstep(farMist*.12,farMist,vDepth);
  gl_FragColor=vec4(mix(vInk,uFog,mist),uOpacity);
}`;

/** 线条按材质批量绘制，颜色直接以 sRGB 数值输出。 */
export class Strokes {
  private readonly vertices: number[] = [];
  private readonly pigments: number[] = [];
  line(a: XYZ, b: XYZ, ink: RGB) {
    this.vertices.push(...a, ...b);
    this.pigments.push(...ink, ...ink);
  }
  private geometry() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.vertices, 3));
    g.setAttribute('tint', new Float32BufferAttribute(this.pigments, 3));
    return g;
  }
  private material(u: Uniforms, farMist: number, alpha: number) {
    return new ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { ...u, uOpacity: { value: alpha }, farMist: { value: farMist } },
      transparent: alpha < 1,
      depthWrite: alpha === 1,
    });
  }
  lines(u: Uniforms, alpha: number, farMist = 54) {
    return new LineSegments(this.geometry(), this.material(u, farMist, alpha));
  }
}

const particleVertex = `
  uniform float uTime, uStory, uPixels;
  uniform float uSize, uOpacity;
  attribute vec3 tint;
  attribute vec3 info;
  varying vec3 vInk;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float seed = info.y;
    float size = info.x;
    float alpha = uOpacity;
    vec3 ink = tint;
    /* MOTION */
    vec4 view = modelViewMatrix * vec4(p,1.);
    float depth = max(0.05,-view.z);
    gl_Position = projectionMatrix * view;
    float focus = 1.-smoothstep(.24,3.1,depth);
    float radius = size*uSize*uPixels/depth;
    gl_PointSize = clamp(radius + focus * 9., 1., 90.);
    alpha *= mix(1.,.48,focus);
    vAlpha = alpha * smoothstep(.08,.6,depth) * (1. - smoothstep(40.,73.,depth));
    vInk = ink;
  }`;

export class Dust {
  readonly xyz: number[] = [];
  readonly pigments: number[] = [];
  readonly detail: number[] = [];
  push(x: number, y: number, z: number, hex: number, size: number, seed: number, value = 0) {
    this.xyz.push(x, y, z);
    this.pigments.push(...color(hex));
    this.detail.push(size, seed, value);
  }
  build(u: Uniforms, motion: string, size = 1, opacity = 1) {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('tint', new Float32BufferAttribute(this.pigments, 3));
    g.setAttribute('info', new Float32BufferAttribute(this.detail, 3));
    const material = new ShaderMaterial({
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      uniforms: { ...u, uSize: { value: size }, uOpacity: { value: opacity } },
      vertexShader: particleVertex.replace('/* MOTION */', motion),
      fragmentShader: `
        varying vec3 vInk;
        varying float vAlpha;
        void main() {
          vec2 p = gl_PointCoord*2.-1.;
          float d = dot(p,p);
          float brightness = exp(-d*27.) + .265*exp(-d*4.);
          float ray = max(exp(-abs(p.x)*36.-abs(p.y)*4.),exp(-abs(p.y)*34.-abs(p.x)*4.));
          brightness += ray*.42;
          gl_FragColor = vec4(vInk,clamp(vAlpha*brightness,0.,1.));
        }`,
    });
    const points = new Points(g, material);
    points.frustumCulled = false;
    return points;
  }
}
