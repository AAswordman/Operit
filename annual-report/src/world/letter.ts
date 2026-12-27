import { DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, type Scene } from 'three';
import { localDate, localTime, pad2 } from '../data/format.ts';
import type { UserReport } from '../data/types.ts';
import { createRandom } from '../sketch/random.ts';
import { paintedTexture } from './atlas.ts';
import { band, phase } from './path.ts';
import type { Uniforms } from './parts.ts';

export function firstLetter(scene: Scene, u: Uniforms, user: UserReport) {
  const text = user.firstMessage;
  const rand = createRandom(user.year + 330);
  const paper = paintedTexture(1080, 806, (c) => {
    c.fillStyle = '#fff2cf';
    c.fillRect(0, 0, 1080, 806);
    for (let i = 0; i < 25000; i++) {
      c.fillStyle = i % 2 ? '#ad825c22' : '#fff9d7a0';
      c.fillRect(rand() * 1080, rand() * 806, 1.7, 2.4);
    }
    c.strokeStyle = '#84593880';
    c.lineWidth = 2;
    c.strokeRect(26, 26, 1028, 754);
    c.lineWidth = 1.3;
    c.strokeStyle = '#bd7d3577';
    c.strokeRect(34, 34, 1012, 738);
    for (const x of [34, 1046])
      for (const y of [34, 772]) {
        c.save();
        c.translate(x, y);
        c.rotate(Math.PI * 0.25);
        c.fillStyle = '#aa5b35';
        c.fillRect(-5, -5, 10, 10);
        c.strokeRect(-11, -11, 22, 22);
        c.restore();
      }
    c.fillStyle = '#af523e';
    c.font = 'italic bold 46px Georgia, serif';
    c.fillText('Operit', 73, 105);
    if (text !== null) {
      const date = localDate(text.at);
      const time = localTime(text.at);
      c.textAlign = 'right';
      c.font = '36px Georgia, serif';
      c.fillText(
        `${date.year}.${pad2(date.month)}.${pad2(date.day)}   ${pad2(time.hour)}:${pad2(time.minute)}`,
        1000,
        102,
      );
    }
    const rows: string[] = [];
    c.textAlign = 'left';
    c.fillStyle = '#152c36';
    c.font = '500 53px "Songti SC","Noto Serif CJK SC","Microsoft YaHei",serif';
    if (text !== null) {
      let line = '';
      for (const char of text.text) {
        if (char === '\n' || c.measureText(line + char).width > 916) {
          rows.push(line);
          line = '';
        }
        if (char !== '\n') line += char;
      }
      if (line) rows.push(line);
    }
    for (let i = 0; i < 6; i++) {
      const y = 210 + i * 84;
      c.fillStyle = '#73522d3d';
      c.fillRect(76, y + 21, 928, 1.93);
      if (i >= rows.length) continue;
      c.fillStyle = '#162e3b';
      c.fillText(i === 5 && rows.length > 6 ? rows[i] + '…' : rows[i], 76, y, 928);
    }
    c.font = '35px "Microsoft YaHei",sans-serif';
    c.fillStyle = '#75513b';
    if (text !== null) c.fillText(`「${text.chatTitle}」`, 67, 729, 775);
    c.translate(934, 698);
    c.rotate(-0.14);
    c.strokeStyle = '#b73627';
    c.lineWidth = 5;
    c.strokeRect(-46, -46, 92, 92);
    c.lineWidth = 1.65;
    c.strokeRect(-53, -53, 106, 106);
    c.fillStyle = '#b73627';
    c.textAlign = 'center';
    c.font = 'bold 39px serif';
    c.fillText('初见', 0, 13);
    for (let i = 0; i < 360; i++) {
      c.fillStyle = '#ffefb566';
      c.fillRect(rand() * 110 - 55, rand() * 110 - 55, 1.71, 2.32);
    }
  });
  const paperGeo = new PlaneGeometry(1, 1, 64, 24);
  const uniform = { value: 0 };
  const m = new ShaderMaterial({
    uniforms: { ...u, paper: { value: paper }, turn: uniform },
    vertexShader: `
      varying vec2 v;
      varying float shade;
      uniform float turn,uTime;
      void main(){
        v=uv;
        vec3 p=position;
        float a=turn*2.95;
        p.z+=(sqrt(p.x*p.x+.00003)-.005)*(sin(a)*1.24+.074);
        p.x*=cos(a*.5);
        p.z+=sin(p.x*6.+uTime)*.022;
        p.z+=.04*cos(p.y*6.)+.0051*sin(p.x*16.+p.y*4.3+uTime*.32);
        p.z+=.066*smoothstep(.57,1.,p.x-p.y);
        shade=.995-turn*(p.x>.0?.1:.43)-.094*exp(-abs(p.x)*93.);
        shade+=.022*sin(p.x*49.)*exp(-abs(p.x)*8.)-.032*pow(abs(2.*p.y),2.);
        shade-=.116*smoothstep(.68,1.,p.x-p.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      varying vec2 v; varying float shade;
      uniform sampler2D paper;
      void main(){gl_FragColor=vec4(texture2D(paper,v,-.48).rgb*shade,1.);}`,
    side: DoubleSide,
  });
  const letter = new Mesh(paperGeo, m);
  scene.add(letter);
  return (t: number, time: number) => {
    letter.visible = text !== null && t > 6.82 && t < 8.52;
    if (!letter.visible) return;
    const fly = phase(t, 8.06, 8.52);
    const opening = band(t, 6.86, 7.86, 8.06, 8.6);
    uniform.value = 1 - opening;
    const wide = phase(u.uAspect.value, 0.89, 1.76);
    const size = (2.13 + 0.86 * wide) * phase(t, 6.82, 7.65);
    letter.position.set(
      0.24 * wide + 5.4 * fly,
      33.16 + 0.235 * wide + Math.cos(time * 0.83) * 0.041 + fly * 1.8,
      -111.5,
    );
    letter.scale.set(size, size * 0.746, size * 0.65);
    letter.rotation.set(-0.08, 0.06 * Math.sin(time * 0.71) + fly * 1.7, 0.06 + 1.6 * fly);
  };
}
