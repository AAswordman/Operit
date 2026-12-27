import { BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial } from 'three';
import { createRandom } from '../sketch/random.ts';
import { color, type Uniforms } from './parts.ts';
import { river } from './path.ts';
import { reflectInWater } from './reflections.ts';

const varieties = 6;

/** 每棵树的枝梢、逆光叶尖和枝干印在同一张透明图集。树高由山坡采样，远景合为一次绘制。 */
function pinePrint(seed: number) {
  const sheet = document.createElement('canvas');
  sheet.width = varieties * 184;
  sheet.height = 320;
  const pen = sheet.getContext('2d');
  if (pen === null) throw new Error('松枝图集需要 Canvas 2D');
  const random = createRandom(seed);
  pen.lineCap = 'round';
  for (let i = 0; i < varieties; i++) {
    const bend = (random() - 0.5) * 22;
    const crown = 0.72 + random() * 0.28;
    pen.save();
    pen.translate(i * 184 + 92, 314);
    const branch = (x: number, y: number, dx: number, dy: number, width: number, light: number) => {
      const end = x + dx,
        top = y + dy;
      const v = Math.round(light * 245);
      pen.strokeStyle = `rgb(${v} ${v} ${v})`;
      pen.lineWidth = width;
      pen.beginPath();
      pen.moveTo(x, y);
      pen.quadraticCurveTo(x + dx * 0.41, y + dy * 0.76, end, top);
      pen.stroke();
    };
    for (let k = 0; k < 53; k++) {
      const h = 0.12 + k * 0.0165;
      const x = bend * h * h,
        y = -h * 305;
      branch(x, y + 40, bend * 0.036 * h, -49, (1 - h) * 7 + 0.48, 0.43);
      if (k < (i % 3) * 4) continue;
      for (const side of [-1, 1]) {
        const span = (1.06 - h) ** 0.72 * crown * (42 + random() * 48);
        const drop = Math.min(30, span * 0.33) * (random() + 0.24);
        branch(x, y, side * span, drop, 1.2 + span * 0.036, 0.51);
        for (let j = 0; j < 15; j++) {
          const t = j / 15,
            lum = 0.51 + 0.26 * t + 0.12 * h + 0.09 * random();
          const tx = x + side * span * t,
            ty = y + drop * t ** 0.81;
          const scale = span * (0.19 + 0.16 * random()) * (1.11 - 0.51 * t) + 3;
          const q = scale * side * (0.21 + 0.33 * random());
          const tuft = scale * (0.29 - random());
          branch(tx, ty, q, tuft, 2.1, lum);
          for (let n = 0; n < 3; n++) {
            const s = n / 3;
            branch(
              tx + s * q,
              ty + s * tuft,
              side * (2 + random() * scale * 0.42),
              random() * 9 - scale * 0.44,
              0.76 + random(),
              lum - 0.07 * random(),
            );
          }
        }
      }
    }
    pen.restore();
  }
  return new CanvasTexture(sheet);
}

export function pineGroves(u: Uniforms, seed: number, heightAt: (x: number, d: number) => number) {
  const rng = createRandom(seed + 311);
  const pos: number[] = [],
    uv: number[] = [],
    tint: number[] = [],
    size: number[] = [],
    index: number[] = [];
  for (let i = 0; i < 2460; i++) {
    const d = rng() * 88 - 10,
      dir = i % 2 ? 1 : -1;
    const margin = d > 0 && d < 69 ? 4.89 : 2.73;
    const x = river(d) + dir * (margin + rng() ** 1.55 * 15.7);
    const y = heightAt(x, d);
    if (y < 0.24) continue;
    const h = (0.34 + 1.49 * rng() ** 2) * (0.87 + 0.16 * Math.cos(d));
    const c = color(i % 4 === 0 ? 0x236366 : i % 3 === 0 ? 0x235159 : 0x14394a, 0.71 + rng() * 0.4);
    const start = size.length;
    const id = Math.floor(rng() * varieties);
    for (let corner = 0; corner < 4; corner++) {
      pos.push(x, y - 0.1 * h, -d);
      uv.push((id + 0.021 + (corner % 2) * 0.958) / varieties, Math.floor(corner / 2));
      tint.push(...c);
      size.push(h);
    }
    index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geometry.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  geometry.setAttribute('span', new Float32BufferAttribute(size, 1));
  const texture = pinePrint(seed);
  const trees = new Mesh(
    geometry,
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...u, atlas: { value: texture } },
      vertexShader: `
      varying vec2 st;
      varying vec3 ink;
      varying float depth;
      uniform float uStory;
      attribute vec3 tint;
      attribute float span;
      void main(){
        st=uv;
        ink=tint;
        float grow=smoothstep(.62,1.,uStory);
        vec3 p=position+vec3(0.,uv.y*span*grow,0.);
        vec4 view=modelViewMatrix*vec4(p,1.);
        view.x+=(fract(uv.x*6.)-.5)*.62*span*grow;
        depth=-view.z;
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      uniform sampler2D atlas;
      uniform vec3 uFog;
      varying vec2 st;
      varying vec3 ink;
      varying float depth;
      void main(){
        vec4 leaf=texture2D(atlas,st);
        if(leaf.a<.39)discard;
        float mist=smoothstep(2.,41.,depth);
        vec3 col=ink*(.24+.86*leaf.r)+vec3(.11,.08,.038)*smoothstep(.6,.94,leaf.r)*st.y;
        gl_FragColor=vec4(mix(col,uFog,mist),1.);
      }`,
    }),
  );
  reflectInWater(trees);
  return { trees, texture };
}
