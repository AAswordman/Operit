import {
  AmbientLight,
  DirectionalLight,
  MeshStandardMaterial,
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  TextureLoader,
  type WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { band, clamp, lerp, phase, TAU } from '../world/path.ts';
import { grain } from '../world/sky.ts';
import { createRandom } from '../sketch/random.ts';
import { timeAt, arrivals, interlude } from './score.ts';
import pilot from './pilot.webp';
import sky from './sky.webp';
import fold from './fold.webp';
import gift from './gift.webp';

// 正交于视线的一层天空和多层实物用同一个渲染器，最前方的信件会掠过镜头。
function skyPlate() {
  const uniforms = {
    opacity: { value: 0 },
    clock: { value: 0 },
    ratio: { value: 1 },
    gold: { value: 0 },
    sceneId: { value: 0 },
  };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader: `
      varying vec2 p;
      uniform float clock,ratio,opacity,gold,sceneId;
      ${grain}
      void main(){
        vec2 q=(p-.5)*vec2(ratio,1.);
        q.x-=smoothstep(.84,1.38,ratio)*.142*ratio;
        vec2 z=q*vec2(2.,3.)+vec2(clock*.024,0.);
        float n=noise(z*1.6)*.55+noise(z*3.8)*.28+noise(z*8.1)*.17;
        vec3 light=mix(vec3(.093,.36,.47),vec3(.95,.534,.262),gold);
        vec3 col=mix(vec3(.009,.038,.11),light,(.6+n*.5)*exp(-4.3*abs(q.y+.162)));
        float r=length(q);
        float a=atan(q.y,q.x);
        float orb=.221+.069*smoothstep(.48,1.,ratio);
        float solar=1.-smoothstep(orb-.002,orb,r);
        vec3 sun=mix(vec3(.34,.764,.791),vec3(1.,.909,.66),gold);
        col+=sun*(.34*exp(-4.7*r)+.42*solar)*(.71+.27*n);
        float edge=r-orb;
        float spoke=abs(fract((a+clock*.007)*28.65)-.5);
        float hands=step(.007,edge)*step(edge,.012+.009*step(.9,cos((a+clock*.007)*30.)))*(1.-smoothstep(.07,.23,spoke));
        col+=vec3(.96,.81,.52)*(.55*hands+.48*exp(-550.*abs(edge-.022))+.41*exp(-840.*abs(edge)));
        for(int i=0;i<4;i++){
          float k=float(i);
          float x=q.x*5.+k*5.+clock*(.009+.005*k);
          float ridge=-.17-.037*k+.073*sin(x*1.43)+.036*noise(vec2(x*5.,k))+.018*noise(vec2(13.*x,k));
          float dy=q.y-ridge;
          vec3 hill=mix(vec3(.104,.273,.326),vec3(.024,.051,.118),k*.305);
          col=mix(col,hill+.095*gold*(1.-k*.3),1.-smoothstep(-.011,.0,dy));
          col+=vec3(.38,.29,.18)*exp(-abs(dy)*382.);
        }
        col*=.54+.46*smoothstep(-.45,-.15,q.y);
        if(sceneId==1.){
          // 星尘在袖边穿过，保留原场景的灯流与星系。
          col=vec3(.017,.035,.102)+.085*n+vec3(.02,.23,.36)*exp(-3.*abs(q.x+.21*sin(q.y*8.+clock*.6)));
        }
        if(sceneId==2.){
          vec2 paper=q;
          float turn=.13+.04*sin(clock*.41);
          paper=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*q;
          float fold=abs(paper.y+abs(paper.x)*.83-.175);
          float ink=1.-smoothstep(.0001,.0014,abs(fract((paper.y+.01*n)*38.)-.5)/38.);
          float page=1.-smoothstep(.19,.54,abs(paper.y));
          col=mix(vec3(.042,.088,.143),vec3(.64,.45,.26),page*(.61+.4*n));
          col+=vec3(.25,.2,.1)*exp(-fold*81.)-.09*ink;
          col+=.16*page*smoothstep(.15,.18,paper.y+abs(paper.x)*.83);
          col=mix(col,vec3(.05,.055,.076),smoothstep(.25,.49,abs(q.y)));
        }
        if(sceneId==3.){
          vec2 d=fract((q+vec2(0.,clock*.002))*14.);
          float grid=1.-smoothstep(.001,.024,min(d.x,d.y));
          col=vec3(.014,.054,.13)+vec3(.035,.23,.28)*exp(-5.*r)+grid*vec3(.035,.075,.093);
          col+=vec3(.46,.8,.78)*exp(-abs(r-.28)*700.)*.4;
        }
        if(sceneId==4.){
          col+=vec3(.32,.13,.028)*exp(-r*2.8);
          float water=noise(vec2(q.x*35.,q.y*293.+clock*1.23));
          col=mix(col,vec3(.04,.14,.18)+vec3(.96,.46,.19)*water*exp(-abs(q.x)*8.)*(1.-smoothstep(.24,.52,-q.y)),1.-smoothstep(-.244,-.237,q.y));
        }
        col+=(hash(gl_FragCoord.xy)-.5)*.027;
        gl_FragColor=vec4(col,opacity);
      }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return { mesh, uniforms };
}

// 信封的折口绕上缘转动，正、反面和封蜡有各自的深度。
function envelope() {
  const pack = new Group();
  const paper = new MeshBasicMaterial({ color: 0xffe5b8, side: DoubleSide });
  const base = new Mesh(new BoxGeometry(1, 0.64, 0.018), paper);
  const flap = new Group();
  flap.position.set(0, 0.314, 0.017);
  const leaf = new Mesh(new CylinderGeometry(0.505, 0.505, 0.006, 3), new MeshBasicMaterial({ color: 0xfff2d7 }));
  leaf.rotation.x = -Math.PI / 2;
  leaf.scale.set(1.11, 1, 0.53);
  leaf.position.y = -0.142;
  const wax = new Mesh(new CylinderGeometry(0.084, 0.082, 0.026, 32), new MeshBasicMaterial({ color: 0xa5422c }));
  wax.rotation.x = Math.PI / 2;
  wax.position.set(0, -0.36, 0.019);
  flap.add(leaf, wax);
  pack.add(base, flap);
  return { pack, flap };
}

function screenMap(ratio: number) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('设备场景需要画布');
  const wash = c.createLinearGradient(0, 0, 0, 512);
  wash.addColorStop(0, '#071c43');
  wash.addColorStop(1, '#257c83');
  c.fillStyle = wash;
  c.fillRect(0, 0, 512, 512);
  c.fillStyle = '#ffe7a1';
  c.beginPath();
  c.ellipse(268, 207, 66 / ratio, 66, 0, 0, TAU);
  c.fill();
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    c.moveTo(0, 512);
    for (let x = 0; x <= 512; x += 2)
      c.lineTo(
        x,
        273 + i * 51 + Math.sin(x * 0.011 + i * 3.5) * 37 + Math.cos(x * 0.033 + i) * 12 + Math.sin(x * 0.16) * 3,
      );
    c.lineTo(512, 512);
    c.fillStyle = ['#6b978c', '#307d80', '#174361', '#0c2038'][i];
    c.fill();
  }
  c.fillStyle = '#e7fcf3';
  c.font = 'bold 28px Georgia';
  c.textAlign = 'center';
  c.fillText('Operit2', 256, 79);
  for (let i = 0; i < 95; i++) {
    const x = 256 + 242 * Math.sin(i * 12.94),
      y = (i * 137.4) % 220;
    c.fillStyle = '#e2edff9a';
    c.fillRect(x, y, 2 / ratio, 2);
  }
  c.fillStyle = '#ebaf62';
  c.beginPath();
  c.moveTo(185, 393);
  c.lineTo(238, 392);
  c.lineTo(261, 331);
  c.lineTo(280, 392);
  c.lineTo(335, 382);
  c.lineTo(287, 419);
  c.lineTo(229, 419);
  c.fill();
  c.fillStyle = '#fff3ce';
  c.beginPath();
  c.moveTo(238, 392);
  c.lineTo(261, 331);
  c.lineTo(267, 397);
  c.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function devices() {
  const group = new Group();
  const gold = new MeshStandardMaterial({ color: 0xb99b72, metalness: 0.62, roughness: 0.35 });
  const dark = new MeshBasicMaterial({ color: 0x061723 });
  const rig = (w: number, h: number) => {
    const rig = new Group();
    const view = new MeshBasicMaterial({ map: screenMap((w - 0.049) / (h - 0.065)) });
    const frame = new Mesh(new RoundedBoxGeometry(w, h, 0.078, 5, 0.063), gold);
    const screen = new Mesh(new PlaneGeometry(w - 0.049, h - 0.065), view);
    screen.position.z = 0.041;
    const rim = new Mesh(new RoundedBoxGeometry(w - 0.017, h - 0.023, 0.032, 5, 0.045), dark);
    rim.position.z = 0.024;
    rig.add(frame, rim, screen);
    group.add(rig);
    return rig;
  };
  const phone = rig(0.435, 0.87),
    laptop = rig(1.19, 0.76);
  const keyboard = new Mesh(new RoundedBoxGeometry(1.24, 0.048, 0.711, 3, 0.024), gold);
  keyboard.position.set(0, -0.391, 0.317);
  laptop.add(keyboard);
  for (let row = 0; row < 4; row++) {
    for (let column = 0; column < 12; column++) {
      const key = new Mesh(new BoxGeometry(0.069, 0.008, 0.068), dark);
      key.position.set((column - 5.5) * 0.091, -0.365, 0.114 + 0.082 * row);
      laptop.add(key);
    }
  }
  const pad = new Mesh(new BoxGeometry(0.388, 0.005, 0.192), new MeshStandardMaterial({ color: 0x725442 }));
  pad.position.set(0, -0.365, 0.53);
  laptop.add(pad);
  const { pack } = envelope();
  group.add(pack);
  return {
    group,
    update(t: number) {
      phone.position.set(-0.682, -0.012, 0.29);
      laptop.position.set(0.4, 0.08, -0.34);
      phone.rotation.y = 0.48 - 0.29 * t;
      laptop.rotation.y = -0.48 + 0.27 * t;
      laptop.rotation.x = 0.23;
      const pass = phase(t, 0.15, 0.83);
      pack.position.set(
        lerp(-0.682, 0.4, pass),
        Math.sin(TAU * 0.5 * pass) * 0.636,
        0.44 + 0.43 * Math.sin(Math.PI * pass),
      );
      pack.rotation.z = 0.18 * Math.sin(TAU * pass);
      pack.scale.setScalar(0.186 + Math.sin(Math.PI * pass) * 0.187);
      pack.rotation.y = Math.sin(TAU * pass) * 0.65;
    },
  };
}

export function theater(renderer: WebGLRenderer) {
  const set = new Scene(),
    lens = new PerspectiveCamera(44, 1, 0.11, 36);
  lens.position.z = 6;
  const key = new DirectionalLight(0xffe2b0, 3.45);
  key.position.set(2, 4, 3);
  set.add(key, new AmbientLight(0xbde4ff, 1.24));
  const backdrop = skyPlate();
  set.add(backdrop.mesh);
  const loader = new TextureLoader();
  const hero = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ transparent: true, depthWrite: false }));
  hero.renderOrder = 2;
  set.add(hero);
  const art = Promise.all(
    [pilot, sky, fold, gift].map(async (url) => {
      const tex = await loader.loadAsync(url);
      tex.colorSpace = SRGBColorSpace;
      return tex;
    }),
  );
  const cast: Awaited<typeof art> = [];
  const ready = art.then((textures) => {
    cast.push(...textures);
  });
  const desk = devices();
  desk.group.traverse((child) => {
    if (child instanceof Mesh) {
      child.material.transparent = true;
      child.renderOrder = 1;
    }
  });
  set.add(desk.group);
  const dice = createRandom(6110);
  const mail = Array.from({ length: 15 }, (_, i) => {
    const prop = envelope();
    const behind = i > 3;
    const depth = behind ? -1.3 - 3.2 * dice() : 1 + 1.5 * dice();
    prop.pack.traverse((child) => {
      if (child instanceof Mesh) {
        child.material.transparent = true;
        child.renderOrder = behind ? -5 : 4;
      }
    });
    set.add(prop.pack);
    return { ...prop, depth, seed: dice(), radius: 0.5 + 0.7 * dice(), behind };
  });
  // 邮件和信使通过真实透视投影形成视差。只转动整体，不对人物做平面变形。
  function paint(position: number, time: number, aspect: number, x: number, y: number, reduced: boolean) {
    const second = timeAt(position);
    const j = interlude(second);
    if (j < 0) return;
    const [a, b, c, d] = arrivals[j];
    const alpha = band(second, a, b, c, d);
    const t = (second - a) / (d - a);
    const wide = phase(aspect, 0.84, 1.38);
    const beat = reduced ? 0 : time;
    lens.aspect = aspect;
    lens.updateProjectionMatrix();
    const z = backdrop.uniforms;
    z.sceneId.value = j;
    z.ratio.value = aspect;
    z.opacity.value = alpha * (j === 1 ? 0.34 : 1);
    z.clock.value = beat;
    z.gold.value = j === 4 ? 0.96 : j === 0 ? 0.73 : j === 2 ? 0.26 : 0;
    const span = clamp(aspect, 0.36, 0.79);
    const center = wide * 0.68 * aspect;
    hero.visible = j !== 3 && cast.length === 4;
    desk.group.visible = j === 3;
    if (j === 3) {
      desk.group.position.set(center, -0.06, 0);
      desk.group.scale.setScalar(span * 1.92 * alpha);
      desk.update(t);
    } else if (hero.visible) {
      const tex = cast[j === 4 ? 3 : j];
      const image = tex.image;
      if (!(image instanceof HTMLImageElement)) throw new Error('信使图像未解码');
      hero.material.map = tex;
      hero.material.opacity = alpha;
      const drift = 0.032 * Math.sin(beat * 1.47);
      const scale = span * (j === 1 ? 3.46 : j === 4 ? 4.15 : 3.92);
      hero.scale.set(scale, (scale * image.height) / image.width, 1);
      const reveal = phase(t, 0.0, 0.37),
        away = phase(t, 0.7, 1);
      const yaw = j === 1 ? -0.28 + 0.68 * t : 0.085 - 0.164 * t;
      hero.position.set(
        center + (j === 1 ? (t - 0.5) * span * 3.2 : (1 - reveal) * 0.44 * span) + x * 0.061,
        (j === 1 ? -0.61 + 1.12 * t : 0.025) + drift + 0.035 * y - (1 - reveal) * 0.36,
        j === 1 ? 1.3 - 3.54 * t : -0.93 * (1 - reveal) + 0.22 * t + away * 1.38,
      );
      hero.rotation.set(-y * 0.026, yaw + x * 0.063, (j === 1 ? 0.19 : -0.081) * (1 - t) + 0.029 * Math.cos(beat * 0.93));
    }
    for (const [i, item] of mail.entries()) {
      const { pack, flap, depth, seed, radius, behind } = item;
      pack.visible = j !== 3;
      const theta = (i + seed) * 2.39996 + beat * (behind ? 0.046 : 0.067) + t * 1.25;
      const r = behind ? radius : 0.987;
      const u = behind ? Math.cos(theta) * r : (i % 2 ? 1 : -1) * (0.83 + 0.125 * Math.sin(theta));
      const v = behind ? Math.sin(theta) * r : (i < 2 ? -1 : 1) * (0.671 + 0.17 * Math.cos(theta));
      pack.position.set(
        (center * (6 - depth)) / 6 + u * span * 2.12 + x * depth * 0.078,
        v * 1.82 + y * depth * 0.072,
        depth,
      );
      pack.rotation.set(Math.sin(theta) * 0.62, Math.cos(theta) * 0.9, theta * 0.68);
      pack.scale.setScalar(alpha * span * (behind ? 0.284 : 0.378) * radius);
      flap.rotation.x = -2.04 * phase(t, 0.19 + 0.18 * seed, 0.77);
    }
    renderer.autoClear = false;
    try {
      renderer.clearDepth();
      renderer.render(set, lens);
    } finally {
      renderer.autoClear = true;
    }
  }
  return {
    ready,
    paint,
    dispose() {
      for (const texture of cast) texture.dispose();
      set.traverse((object) => {
        if (object instanceof Mesh) {
          object.geometry.dispose();
          object.material.dispose();
        }
      });
    },
  };
}
