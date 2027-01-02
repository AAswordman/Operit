import { DoubleSide, Group, Mesh, ShaderMaterial, PlaneGeometry, Vector3, type Scene } from 'three';
import type { UserReport } from '../data/types.ts';
import { createRandom } from '../sketch/random.ts';
import { timepiece } from './hourglass.ts';
import { mechanism } from './clockwork.ts';
import { paintedTexture } from './atlas.ts';
import { Strokes, Dust, color, type Uniforms, type XYZ } from './parts.ts';
import { band, lerp, phase, TAU } from './path.ts';

function rippleWord(u: Uniforms, text: string, count: number, n: number) {
  const map = paintedTexture(1080, 260, (c) => {
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    c.font = '600 119px "Songti SC","STKaiti","KaiTi","Noto Serif CJK SC","SimSun",serif';
    const foil = c.createLinearGradient(0, 27, 0, 153);
    foil.addColorStop(0, '#fffde2');
    foil.addColorStop(0.53, n === 1 ? '#daffff' : '#fff2cc');
    foil.addColorStop(1, n === 1 ? '#87d8d4' : '#ebac5d');
    c.fillStyle = foil;
    c.fillText(text, 540, 88, 928);
    c.fillStyle = n === 1 ? '#b8f4eb' : '#f9cc87';
    c.font = 'bold 51px Georgia,"Noto Serif CJK SC",serif';
    c.fillText(`×  ${count.toLocaleString('zh-CN')}`, 540, 203, 310);
    for (const side of [-1, 1]) {
      c.fillRect(540 + side * 121, 202, side * 127, 3.4);
      const x = 540 + side * 266;
      c.beginPath();
      c.moveTo(x - 9, 202);
      c.quadraticCurveTo(x, 202, x, 190);
      c.quadraticCurveTo(x, 202, x + 9, 202);
      c.quadraticCurveTo(x, 202, x, 214);
      c.quadraticCurveTo(x, 202, x - 9, 202);
      c.fill();
    }
  });
  const material = new ShaderMaterial({
    uniforms: { ...u, art: { value: map }, fade: { value: 0 }, index: { value: n } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    vertexShader: `
      uniform float uTime,uStory,index;
      varying vec2 st;
      varying float curl;
      void main(){
        st=uv;
        vec3 p=position;
        float x=p.x;
        float edge=pow(smoothstep(.71,4.92,abs(x)),1.51);
        float a=x*.77+index*2.47+uTime*.237;
        float bow=sin(a)*edge;
        float fold=edge*(.26+.76*cos(a*.8+index));
        p.z+=.17*cos(1.12*x)+edge*(1.2*cos(a)-1.74)+p.y*sin(fold*2.43);
        p.y=p.y*cos(fold*2.43)+.064*sin(a)+.8*bow;
        p.x+=.31*bow-1.17*edge*sign(x);
        curl=.5+.5*sin(fold*3.14);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D art;
      uniform float fade,index,uTime;
      varying vec2 st;
      varying float curl;
      void main(){
        vec2 label=(st-.5)*vec2(2.95,1.22)+.5;
        vec4 letter=texture2D(art,label,-.42);
        float alpha=smoothstep(.048,.67,letter.a);
        float end=smoothstep(.03,.33,st.x)*(1.-smoothstep(.67,.97,st.x));
        float x=abs(st.x-.5);
        float hem=abs(2.*st.y-1.);
        float weave=pow(abs(cos(st.y*91.+.34*sin(st.x*24.))),17.)*.094;
        float thread=1.-smoothstep(.0,.016+fwidth(hem),abs(hem-.925));
        float shine=.4+.6*pow(.5+.5*sin(st.x*31.+uTime*.76),3.);
        vec3 silk=mix(vec3(.044,.123,.16),vec3(.12,.324,.428),curl);
        vec3 gold=index==1.?vec3(.43,.96,.99):vec3(.99,.706,.342);
        silk+=weave*gold+thread*gold*shine*.79;
        float body=end*(.37+.163*smoothstep(.064,.201,x))*(.76+.24*curl);
        body+=.41*thread*end;
        vec3 ink=mix(silk,mix(gold,letter.rgb,.17+.83*letter.a),alpha);
        gl_FragColor=vec4(ink,fade*max(body,alpha));
      }`,
  });
  const word = new Mesh(new PlaneGeometry(9.51, 0.931, 98, 7), material);
  word.renderOrder = 2;
  return word;
}

export function echoes(scene: Scene, u: Uniforms, user: UserReport) {
  const group = new Group();
  const ink = new Strokes();
  const drops = new Dust();
  const rand = createRandom(user.year + 114);
  for (let j = 0; j < 24; j++) {
    const line = (n: number): XYZ => {
      const s = n * 0.14;
      const opening = phase(s, 0, 5.9);
      const a = 0.33 * s + lerp((TAU * j) / 24, j * 0.034 + 0.78, opening);
      const r = lerp(0.651, 1.24 + j * 0.055, opening);
      return [Math.cos(a) * r, 33.19 + 0.33 * opening + Math.sin(a) * r, -172.31 - s];
    };
    for (let i = 0; i < 214; i++) {
      ink.line(line(i), line(i + 1), color(j % 3 ? 0x588cb4 : 0xffce7d));
      if (rand() > 0.76) drops.push(...line(i), 0xffde97, rand() * 0.123, rand());
    }
  }
  const words: ReturnType<typeof rippleWord>[] = [];
  if (user.conversation !== null) {
    for (const [i, p] of user.conversation.phrases.entries()) {
      const word = rippleWord(u, p.text, p.count, i);
      word.position.z = -186.7 - i * 0.63;
      word.rotation.set(0.07, -0.14 + i * 0.19, 0.09 * Math.sin(i * 5));
      words.push(word);
    }
  }
  group.add(ink.lines(u, 0.37), drops.build(u, 'alpha*=.7+.26*sin(uTime+seed*30.);'), ...words);
  const drive = user.tools.top.length > 0 ? mechanism(u, user.tools.top) : null;
  if (drive !== null) scene.add(drive.object);
  scene.add(group);
  return (t: number, time: number) => {
    group.visible = t > 11.75 && t < 14.74;
    group.position.y = 0.51 * band(t, 12.18, 12.53, 12.58, 12.91);
    const size = 1 + 0.227 * phase(u.uAspect.value, 0.95, 1.82);
    for (let i = 0; i < words.length; i++) {
      const word = words[i];
      word.position.y = 33.83 + (0.53 - i) * 1.053 * size;
      word.scale.setScalar(size);
      word.material.uniforms.fade.value = band(
        t,
        12.38 + i * 0.053,
        12.848 + i * 0.043,
        13.15 + i * 0.033,
        13.52 + i * 0.034,
      );
      word.position.x =
        Math.sin(i * 4.82 + time * 0.27) * 0.18 + (i % 2 ? 1 : -1) * 2.92 * (1 - band(t, 12.36, 12.94, 13.12, 13.57));
    }
    drive?.paint(t, time);
  };
}

export function hourglass(scene: Scene, u: Uniforms, user: UserReport) {
  const glass = timepiece(u);
  const rand = createRandom(user.year + 622);
  // 镜头越过瓶颈，金砂从下舱延伸至树根。同一个粒子的去向由滚动位置决定，回滚时沿原弧线返回。
  const stream = new Dust();
  if (user.memoryMap.stars.length > 0) {
    for (let i = 0; i < 1550; i++) {
      const a = i * 2.39996;
      stream.push(
        Math.sin(a),
        rand(),
        Math.cos(a),
        i % 5 === 0 ? 0x93e4db : 0xffbe6b,
        0.02 + rand() * 0.052,
        rand(),
        i / 1550,
      );
    }
  }
  const source = { value: new Vector3(0, 30.98, -210.64) };
  const path = stream.build(
    u,
    `
    float t=smoothstep(15.04,15.99,uStory);
    float s=clamp(t*1.85-.84*info.z,0.,1.);
    float pulse=sin(s*3.14159265);
    float r=.019+(.035+p.y*.38)*pulse+.51*s*s*s;
    float turn=5.4*s+seed*.7;
    vec2 swirl=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*p.xz*r;
    p=vec3(1.22*sin(s*6.283185)*pulse+swirl.x,
      30.98+.77*sin(2.4*s)+pulse*(.61+swirl.y)+.34*sin(seed*19.)*s*s,
      -210.64-14.76*s+swirl.y);
    float begin=1.-smoothstep(.013,.44,s);
    p+=begin*(origin-vec3(0.,30.98,-210.64))*(1.-smoothstep(15.414,15.49,uStory));
    p.y+=.76*begin*sin(min(1.,s*4.4)*3.14159);
    alpha*=smoothstep(.0,.016,s)*(1.-smoothstep(.83,1.,s));
  `,
  );
  path.material.uniforms.origin = source;
  path.material.vertexShader = 'uniform vec3 origin;\n' + path.material.vertexShader;
  // 机芯边缘的金屑先绕过镜头，再落到上盖，遮接退场的外圈和远处的沙漏。
  const arc = new Dust();
  for (let i = 0; i < 1250; i++) {
    const s = rand(),
      a = s * 7.12 + 0.71 + 0.124 * rand();
    const radius = 1.19 + 1.63 * (1 - s) + 0.27 * rand() ** 3;
    arc.push(
      Math.cos(a) * radius,
      Math.sin(a) * radius,
      -197.78 - 12.82 * s,
      i % 4 === 0 ? 0x5ecee1 : 0xffbb54,
      0.013 + 0.076 * rand() ** 3,
      rand(),
      s,
    );
  }
  const braid = arc.build(
    u,
    `
    float a=-.41*uStory+.09*uTime+4.12;
    float s=info.z;
    p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;
    p.y+=33.62+1.03*s;
    alpha*=(.72+.28*sin(uTime*1.3+seed*14.))*sin(3.14159*s);
  `,
  );
  scene.add(path, glass.group, braid);
  return {
    dispose: glass.dispose,
    paint(t: number, time: number) {
      path.visible = t > 15.05 && t < 15.99 && user.memoryMap.stars.length > 0;
      path.material.uniforms.uOpacity.value = band(t, 15.05, 15.23, 15.73, 15.99);
      braid.visible = t > 14.12 && t < 14.93;
      braid.material.uniforms.uOpacity.value = band(t, 14.12, 14.37, 14.54, 14.93);
      glass.group.visible = t > 14.115 && t < 15.495;
      if (!glass.group.visible) return;
      const amount = band(t, 14.115, 14.44, 15.09, 15.496);
      glass.paint(t, time, Math.max(0.0001, amount));
      if (path.visible) {
        source.value.set(0, lerp(-1.41, 2.08, phase(t, 15.21, 15.33)), 0);
        glass.group.localToWorld(source.value);
      }
    },
  };
}
