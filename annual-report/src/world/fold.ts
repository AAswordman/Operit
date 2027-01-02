import {
  Group,
  BufferGeometry,
  Float32BufferAttribute,
  ShaderMaterial,
  Mesh,
  DoubleSide,
  Vector3,
  type Vector2,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { Strokes, Dust, color, type Uniforms, type XYZ } from './parts.ts';
import { lerp, phase, river, returnY, returnZ } from './path.ts';
import { reflectInWater } from './reflections.ts';
import { grain } from './sky.ts';

/** 纸船的折痕两侧使用不同的暖色，顶角和舷侧随滚动张开。 */
export function origami(scene: Scene, u: Uniforms, camera: PerspectiveCamera, water: Vector3, size: Vector2) {
  const group = new Group();
  scene.add(group);
  const paper = new BufferGeometry();
  const corners: number[] = [],
    tint: number[] = [];
  const seams = new Strokes();
  const a: XYZ = [-1, 0.52, 0],
    b: XYZ = [1, 0.52, 0];
  const left: XYZ = [-0.52, 0, 0.12],
    right: XYZ = [0.52, 0, 0.12];
  const ridge: XYZ = [-0.07, 1.12, -0.05],
    mid: XYZ = [0, 0.05, 0.21];
  const port: XYZ = [-0.47, 0.34, 0.07],
    bow: XYZ = [0.46, 0.34, 0.07];
  const lip: XYZ = [0, 0.28, 0.38],
    aft: XYZ = [0, 0.28, -0.38];
  const face = (p: XYZ, q: XYZ, r: XYZ, hex: number) => {
    corners.push(...p, ...q, ...r);
    const ink = color(hex);
    tint.push(...ink, ...ink, ...ink);
    seams.line(p, q, color(0xffde95));
  };
  face(a, aft, mid, 0x96313a);
  face(aft, b, mid, 0xe96035);
  face(port, ridge, mid, 0xffb147);
  face(ridge, bow, mid, 0xfff0ba);
  face(port, aft, ridge, 0xf67135);
  face(bow, ridge, aft, 0xffcf6e);
  seams.line(ridge, mid, color(0xfff2c5));
  // 折入两翼，在船舷与帆尖之间保留两处负形，俯视也能辨认纸船轮廓。
  face(a, port, mid, 0xea4b27);
  face(bow, b, mid, 0xff7b3f);
  face(a, lip, left, 0xf5572e);
  face(lip, b, right, 0xffac52);
  face(left, lip, mid, 0xff7834);
  face(mid, lip, right, 0xffde84);
  face(left, mid, right, 0x94333a);
  paper.setAttribute('position', new Float32BufferAttribute(corners, 3));
  paper.setAttribute('tint', new Float32BufferAttribute(tint, 3));
  const hull = new Mesh(
    paper,
    new ShaderMaterial({
      side: DoubleSide,
      vertexShader: `
    attribute vec3 tint;
    varying vec3 ink, paper;
    void main(){
      ink=tint;paper=position;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
      fragmentShader: `
    varying vec3 ink, paper;
    ${grain}
    void main(){
      vec2 p=paper.xy+paper.z*vec2(.55,-.81);
      float fibre=noise(p*vec2(73.,237.))-.5;
      float pulp=hash(floor(p*315.))-.5;
      float light=.8+.23*smoothstep(.02,.67,paper.y)+.22*exp(-length(p-vec2(.14,.4))*3.2);
      vec3 col=ink*light+vec3(.14,.091,.06)*(fibre+pulp);
      float fold=abs(paper.y-.25-abs(paper.x)*.26);
      col+=vec3(.12,.077,.044)*exp(-49.*fold);
      col*=1.-.32*exp(-length(paper-vec3(0.,.21,.11))*6.1);
      gl_FragColor=vec4(col,1.);
    }`,
    }),
  );
  const wire = seams.lines(u, 0.72);
  const lights = new Dust();
  lights.push(0, 0.35, 0.42, 0xff8f2b, 2.2, 0);
  lights.push(-0.07, 1.12, -0.02, 0xffbe43, 0.29, 0);
  for (let i = 0; i < 47; i++) lights.push(Math.sin(i * 66), 0.72, 0, 0xffde77, 0.055 + (i % 4) * 0.02, i / 48, 1);
  const sparks = lights.build(
    u,
    `
    if(info.z>.5){
      float life=fract(seed*17.+uTime*.24+uStory*.6);
      p.y+=.27+life*(1.2+seed);
      p.x*=life*.54;
      p.x+=sin(seed*89.+uTime*2.)*.1;
      p.z+=life*life*2.4;
      alpha*=sin(life*3.14159);
    }else if(seed==0. && size>1.) alpha*=.4;
  `,
  );
  group.add(hull, wire, sparks);
  reflectInWater(group);
  const flight = new Vector3();
  const ray = new Vector3();
  return (t: number, time: number) => {
    const launch = phase(t, 3.36, 4.16);
    const fold = phase(t, 0.05, 0.9);
    const end = phase(t, 17.335, 17.957);
    const home = phase(t, 16.59, 16.99);
    const angle = camera.rotation.x;
    const depth = -camera.position.z;
    const distance = lerp(5.4, 9.6, phase(t, 1.8, 3.12));
    const along = depth + distance;
    const boatX = lerp(river(along), camera.position.x - Math.sin(camera.rotation.y) * distance, 0.54);
    const atEnd = t > 16;
    const hover = 0.014 * Math.sin(time * 1.76);
    const pos = group.position;
    if (atEnd) {
      const bow = phase(t, 16.67, 17.75);
      const rest = -230 + size.height * 0.065;
      pos.set(0, lerp(returnY(t) - 0.13, 32, end) + hover, lerp(returnZ(t), rest, end));
      group.rotation.set(lerp(-0.32, -1.35, bow), lerp(0.41, -0.08, bow), 0.01 * Math.sin(time * 1.8), 'XYZ');
      group.scale.setScalar(home * lerp(0.612, 0.077 * size.width, end));
    } else {
      const start = phase(t, 0.45, 0.83);
      const onWater = 0.022 + hover;
      flight
        .set(0.05, -0.19, -1)
        .normalize()
        .multiplyScalar(6.35)
        .applyQuaternion(camera.quaternion)
        .add(camera.position);
      // 贴着镜头下方的视线落到水面，避免从俯视转平视时纸船滑出画幅。
      ray.set(0, -0.38 / camera.projectionMatrix.elements[5], -1).applyQuaternion(camera.quaternion);
      const hit = (camera.position.y - onWater) / Math.max(0.02, -ray.y);
      pos.copy(camera.position).addScaledVector(ray, hit);
      pos.x = lerp(pos.x, boatX, start);
      pos.z = lerp(pos.z, -along, start);
      pos.lerp(flight, launch);
      // 起笔时将船压在地图上，镜头降低后舷侧才完全立起来。
      pos.y += Math.sin(fold * Math.PI) * 0.49;
      group.rotation.set(
        lerp(-1.4, -0.07, fold) + Math.sin(time * 1.4) * 0.033 + angle * launch,
        lerp(-0.06, 0.38 + 0.2 * Math.sin(t * 4), fold),
        Math.sin(time * 1.8) * 0.035 + 0.13 * Math.sin(t * 5) * fold,
      );
      const scale = lerp(size.width * 0.133, 0.426, fold) * (1 - phase(t, 4.38, 5.47));
      group.scale.set(scale, scale * (0.81 + 0.19 * fold), scale);
    }
    group.visible = t < 5.47 || home > 0.001;
    sparks.material.uniforms.uSize.value = group.scale.x;
    water.copy(pos);
  };
}
