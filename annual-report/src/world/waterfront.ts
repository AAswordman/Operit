import { DoubleSide, Group, Mesh, ShaderMaterial } from 'three';
import { Strokes, Dust, color, type Uniforms, type XYZ } from './parts.ts';
import { lerp } from './path.ts';
import { grain } from './sky.ts';
import { reflectInWater } from './reflections.ts';
import { Surface } from './surface.ts';

export const wood = 0,
  plaster = 1,
  tile = 2,
  paper = 3,
  stone = 4,
  gold = 5,
  silk = 6,
  screen = 7,
  sign = 8,
  copper = 9;
export const quay = { start: 2.107, end: 5.48, post: 2.21, length: 68, posts: 52, cadence: 3 };
const lacquer = 0x44303a,
  bronze = 0xd28a45,
  char = 0x172637;

const vertex = `
attribute vec3 tint;
attribute float finish;
uniform float uTime;
varying vec3 ink, where, n;
varying vec2 st;
varying float kind, depth;
void main(){
  ink=tint;
  kind=finish;
  st=uv;
  vec3 local=position;
  if(finish>7.5 && finish<8.5){
    float gust=1.34*uTime+uv.y*4.6+uv.x*2.17+position.z;
    local.x+=.092*sin(gust)*(1.-uv.y);
    local.y+=.028*cos(gust*1.35)*(1.-uv.y);
  }
  vec4 world=modelMatrix*vec4(local,1.);
  where=world.xyz;
  n=normalMatrix*normal;
  vec4 p=viewMatrix*world;
  depth=-p.z;
  gl_Position=projectionMatrix*p;
}`;
const fragment = `
uniform vec3 uFog;
uniform float uTime,uStory;
varying vec3 ink, where, n;
varying vec2 st;
varying float kind,depth;
${grain}

// 短于像素的瓦楞、窗棂、灯骨收敛到平均亮度，远处不产生闪烁的棋盘纹。
float bars(float x,float halfWidth){
  float w=.65*fwidth(x)+.0001;
  return (1.-smoothstep(halfWidth-w,halfWidth+w,abs(fract(x+.5)-.5)))*(1.-smoothstep(.28,.8,w));
}
float frame(vec2 p,float width){
  vec2 q=abs(p-.5);
  float d=.5-max(q.x,q.y);
  return 1.-smoothstep(width,width+fwidth(d)+.0001,d);
}
void main(){
  if(depth>33. && hash(gl_FragCoord.xy)<smoothstep(33.,43.,depth))discard;
  vec3 N=normalize(n);
  vec3 P=(viewMatrix*vec4(where,1.)).xyz;
  vec3 eye=normalize(-P);
  if(dot(N,eye)<0.) N=-N;
  vec3 sun=mat3(viewMatrix)*normalize(vec3(.58,.78,-.29));
  vec3 up=mat3(viewMatrix)[1];
  float key=max(0.,dot(N,sun)), sky=max(0.,dot(N,up));
  float day=1.-smoothstep(1.1,3.9,uStory);
  float fog=smoothstep(3.,43.,depth);
  vec3 light=mix(vec3(.54,.62,.78),vec3(.75,.8,.92),day)+sky*vec3(.34,.39,.44)+key*vec3(.42,.25,.12);
  vec3 patina=vec3(.098,.07,.044);
  vec2 p=vec2(where.x+where.z*.93,where.y);
  float fibres=noise(p*vec2(72.,6.2))-.5;
  float fine=hash(floor(p*105.))-.5;
  float edge=1.-max(0.,dot(N,eye));
  float glow=1.;
  vec3 col=ink*light;
  if(kind<.5){
    col*=.83+.18*fibres+.14*noise(p*vec2(23.,1.7));
    col+=patina*(pow(edge,4.)+.16*bars(st.x*8.,.028));
  }else if(kind<1.5){
    float recess=1.-.58*pow(st.y,3.)-.22*pow(abs(st.x*2.-1.),6.);
    col*=recess*(.93+fine*.13+.19*(noise(p*5.)-.5));
    col+=vec3(.19,.068,.018)*exp(-abs(st.y-.54)*3.8);
    col*=1.-.37*bars(p.x*2.6,.035);
  }else if(kind<2.5){
    float seam=p.x*12.7;
    float scallop=bars(seam,.125);
    float lip=bars(st.y*6.6+.07*sin(seam*6.28),.055);
    float tileAO=.67+.33*st.y-.2*lip;
    col=ink*light*(tileAO+.18*scallop+.14*noise(p*16.));
    col+=vec3(.23,.34,.34)*(scallop*.27+pow(edge,5.)*.5);
    col+=vec3(.68,.33,.1)*bars(seam-.147,.041)*(.21+.29*key);
    col=mix(col,vec3(.075,.069,.082),.57*(1.-smoothstep(.01,.08,st.y)));
  }else if(kind<3.5){
    vec2 uv=abs(st-.5);
    float centre=clamp(1.-dot(uv,uv)*2.4,0.,1.);
    float grid=max(bars(st.x*3.,.052),bars(st.y*3.,.046));
    float fret=max(bars(st.y*7.-.32,.05),bars(st.x*6.,.048))*smoothstep(.28,.36,uv.y);
    vec3 fibre=ink*(.73+.34*centre+.13*fine+.023*sin(uTime*1.35+where.x*61.));
    col=mix(fibre,vec3(.22,.097,.056),max(.59*grid,.5*fret));
    col=mix(col,vec3(.086,.052,.06),frame(st,.049)*.88);
    glow=.7;
  }else if(kind<4.5){
    vec2 brick=sky>.7 ? where.xz*vec2(2.,3.6) : p*vec2(2.6,7.2);
    brick.x+=mod(floor(brick.y),2.)*.5;
    float crack=max(bars(brick.x,.018),bars(brick.y,.059));
    col*=.85+hash(floor(brick))*.23-.35*crack+.17*fine;
    col*=.57+.43*smoothstep(.0,.33,where.y);
    col+=vec3(.041,.094,.085)*(1.-smoothstep(.01,.19,where.y))*(.8+noise(p*23.));
    if(sky>.7){
      // 与桩头、灯的位置共用岸线参数。靠近柱脚有接触阴影，水磨石只在灯下留下暖反光。
      float along=st.x*${quay.posts.toFixed(1)};
      float crossway=st.y*${(quay.end - quay.start).toFixed(4)}-${(quay.post - quay.start).toFixed(4)};
      float spacing=${(quay.length / quay.posts).toFixed(6)};
      float cadence=${quay.cadence.toFixed(1)};
      float post=(fract(along+.5)-.5)*spacing;
      float lamp=(fract((along-1.)/cadence+.5)-.5)*spacing*cadence;
      vec2 delta=vec2(crossway,post);
      float toe=exp(-dot(delta,delta)*43.);
      float beam=exp(-abs(post+.38*crossway)*19.)*exp(-3.8*abs(crossway));
      float pool=exp(-2.*(crossway*crossway+lamp*lamp));
      float damp=clamp(.16+.82*noise(where.xz*5.)+.16*fine,0.,1.);
      col*=.97-.35*smoothstep(.21,.96,crossway);
      col+=vec3(.49,.21,.058)*pool*(.56+.48*damp);
      col+=vec3(.078,.102,.124)*damp*pow(max(0.,edge),2.);
      col*=1.-.78*toe-.17*beam;
    }
  }else if(kind<5.5 || kind>8.5){
    vec3 r=reflect(-eye,N);
    float band1=pow(max(0.,1.-abs(r.x*.82+r.y*.49-.32)),7.);
    float band2=pow(max(0.,1.-abs(r.y+.36)),18.);
    float trim=kind>8.5 ? (1.-.33*bars(st.y*72.,.15)) : 1.;
    col=(ink*(.48+.31*key+.23*day)+vec3(.99,.74,.47)*(.48*band1+.53*band2+.32*edge*edge))*trim;
    col+=vec3(.98,.54,.24)*.28*smoothstep(.8,1.,abs(st.x*2.-1.));
  }else if(kind<6.5){
    float bamboo=bars(st.x*12.,.052);
    float rim=smoothstep(.28,.49,abs(st.y-.5));
    float stripe=bars(st.y*16.,.088);
    float flicker=.9+.052*sin(where.x*13.+uTime*1.6);
    vec3 warm=mix(ink,vec3(1.,.86,.43),max(0.,1.-rim-edge*edge)*.81);
    col=warm*(flicker-.17*bamboo-.075*stripe-.28*rim+.074*fine);
    col+=vec3(.46,.192,.055)*exp(-pow(abs(st.y-.43)*3.8,2.));
    col=mix(col,vec3(1.,.72,.29),bars(st.y*1.21-.105,.014)*.71);
    glow=.61;
  }else if(kind<7.5){
    float grid=max(bars(p.x*8.,.092),bars(st.y*4.,.076));
    col=mix(ink*(.42+.41*noise(p*1.3)),vec3(.069,.072,.1),max(frame(st,.07),grid));
    col+=vec3(.18,.08,.05)*exp(-abs(st.y-.82)*3.6);
    col*=.68+.27*smoothstep(.0,.176,min(st.y,1.-st.y))+.086*noise(p*18.);
    col+=vec3(.104,.15,.166)*pow(max(edge,0.),3.)*(1.-grid)*(.15+.75*st.y);
  }else{
    float disks=length(vec2((st.x-.5)*.84,fract(st.y*3.)-.5));
    float motif=1.-smoothstep(.01,.031,abs(disks-.235));
    col=ink*(.89+.15*fibres-.22*frame(st,.12));
    col=mix(col,vec3(1.,.72,.4),max(motif,bars(st.x*1.14-.071,.018))*.92);
  }
  col=mix(col,uFog,clamp(fog*glow,0.,1.));
  gl_FragColor=vec4(col,1.);
}`;

export interface House {
  x: number;
  d: number;
  width: number;
  length: number;
  base: number;
  height: number;
  roof: number;
  wall: number;
  side: number;
}

/** 瓦、木、石和灯共用一次实体提交。细缆、灯晕单独混合，不用透明方块叠亮窗户。 */
export class Waterfront {
  readonly skin = new Surface();
  readonly lines = new Strokes();
  readonly glow = new Dust();

  build(u: Uniforms) {
    const group = new Group();
    const mesh = new Mesh(
      this.skin.geometry(),
      new ShaderMaterial({
        uniforms: { ...u },
        vertexShader: vertex,
        fragmentShader: fragment,
        side: DoubleSide,
      }),
    );
    const bloom = this.glow.build(
      u,
      `
      alpha*=(.61+.09*sin(uTime*1.47+seed*37.))*info.z;
      alpha*=1.-smoothstep(18.,36.,cameraPosition.z-position.z);
    `,
    );
    group.add(mesh, this.lines.lines(u, 0.78, 43), bloom);
    reflectInWater(group);
    return group;
  }

  post(x: number, y: number, z: number, h: number, r: number, hex = lacquer) {
    this.skin.turn(x, z, 8, 1, (t) => [r, y + h * t], hex, wood);
    this.skin.turn(
      x,
      z,
      12,
      4,
      (t) => [r * 1.27 * Math.cos(t * 1.57), y + h - 0.5 * r + 1.47 * r * Math.sin(1.57 * t)],
      bronze,
      gold,
    );
  }

  lamp(p: XYZ, radius: number, hex: number, tassel = true) {
    const [x, y, z] = p;
    const r = radius;
    this.skin.turn(
      x,
      z,
      16,
      10,
      (t) => {
        const a = (t - 0.5) * 2.32;
        return [r * Math.cos(a) ** 0.77, y + 1.32 * r * Math.sin(a)];
      },
      hex,
      silk,
    );
    for (const sign of [-1, 1]) {
      this.skin.turn(x, z, 12, 2, (t) => [r * 0.55 * (1 - t * t * t), y + sign * r * (1.16 + 0.24 * t)], 0x8a4526, gold);
    }
    if (tassel) {
      this.skin.turn(x, z, 8, 3, (t) => [r * (0.037 + 0.095 * t), y - r * (1.37 + 1.01 * t)], 0xd03825, wood);
      this.lines.line([x, y - r * 1.4, z], [x, y - r * 2.48, z], color(0xffb842));
    }
    this.glow.push(x, y, z + 1.07 * r, 0xff7327, 8.3 * r, x + y, 0.94);
  }

  roof(x: number, y: number, z: number, w: number, l: number, rise: number, hex: number, detail: boolean) {
    const cols = detail ? 14 : 8,
      rows = detail ? 7 : 5;
    const fin = detail ? 0.033 : 0.026;
    const ridge = w * 0.19;
    // 四条檐线向角部抬升，向内收为横脊。顶面和立面共用边界方程。
    for (let i = 0; i < 4; i++) {
      const long = i % 2 === 0;
      const dir = i < 2 ? 1 : -1;
      const at = (s: number, t: number): XYZ => {
        const q = 2 * s - 1;
        const a = lerp(w * 0.5, ridge, t),
          b = l * 0.5 * (1 - t);
        const up = rise * (0.24 * t + 0.76 * t * t) + Math.min(0.245, 0.13 * w) * Math.pow(q, 4) * (1 - t) ** 2;
        return [x + dir * a * (long ? q : 1), y + up, z + dir * b * (long ? 1 : -q)];
      };
      this.skin.patch(cols, rows, at, hex, tile);
      this.skin.patch(
        cols,
        1,
        (s, t) => {
          const p = at(s, 0);
          p[1] -= t * 0.082;
          return p;
        },
        char,
        wood,
      );
      if (detail) {
        this.skin.tube(
          cols,
          5,
          (t) => at(t, 0),
          () => fin * 0.56,
          bronze,
          gold,
        );
        this.skin.tube(
          rows,
          5,
          (t) => at(0, t),
          () => fin * 0.76,
          0xac6631,
          gold,
        );
      }
      this.skin.patch(
        cols,
        1,
        (s, t) => {
          const p = at(s, 0);
          return [lerp(p[0], x, t * 0.39), lerp(p[1] - 0.081, y - 0.15, t), lerp(p[2], z, t * 0.39)];
        },
        0x512f2d,
        wood,
      );
    }
    this.skin.tube(
      12,
      6,
      (t) => [x + ridge * 2.34 * (t - 0.5), y + rise + 0.097 * Math.pow(2 * t - 1, 6), z],
      () => fin * 1.55,
      0xa96b38,
      gold,
    );
  }

  house(h: House, count: number, role: 'calendar' | 'stall' | 'lane') {
    const { x, d, width: w, length: l, base, height, roof, wall, side } = h;
    const z = -d,
      principal = role === 'calendar',
      stall = role === 'stall',
      full = principal || stall;
    const rows = Math.ceil(count / 10);
    const floors = principal ? Math.max(1, Math.ceil(rows / 3)) : Math.max(1, Math.round(height / 1.48));
    const storey = height / floors;
    const bandHeight = Math.min(0.21, storey * 0.19);
    for (let i = 0; i < 4; i++) {
      const front = i % 2 === 0,
        dir = i < 2 ? 1 : -1;
      const facade = (s: number, y: number, out: number): XYZ => [
        x + dir * (front ? w * (s - 0.5) : w * 0.5 + out),
        y,
        z + dir * (front ? l * 0.5 + out : l * (0.5 - s)),
      ];
      const waterside = !front && dir === -side;
      const near = i === 0 || waterside;
      const width = front ? w : l;
      const bays = front ? 4 : 6;
      const face = (a: number, b: number, y: number, dy: number, out: number, hex: number, material: number) => {
        this.skin.patch(1, 1, (s, t) => facade(lerp(a, b, s), y + dy * t, out), hex, material);
      };
      for (let f = 0; f < floors; f++) {
        const low = base + f * storey;
        face(0, 1, low, storey, 0, wall, plaster);
        face(0, 1, low, bandHeight * 0.72, 0.014, 0x312233, wood);
        if (near) {
          face(0, 1, low + storey - bandHeight * 0.5, bandHeight * 0.46, 0.025, lacquer, wood);
          if (full) face(0, 1, low + 0.022, 0.021, 0.026, 0xca803a, gold);
        }
        if (!principal || !near) {
          const tint = stall ? 0xe4794b : 0x406071;
          face(0.055, 0.945, low + storey * 0.18, storey * 0.67, 0.021, tint, screen);
        }
        if (full && near && f > 0) {
          // 楼层分缝承接上下两组灯窗，围栏的曲度与屋檐保持一致。
          const edge = (s: number, t: number): XYZ =>
            facade(s, low + 0.07 * s ** 12 + 0.07 * (1 - s) ** 12 + 0.045 * t, 0.149 - 0.14 * t);
          this.skin.patch(8, 1, edge, roof, tile);
          this.skin.patch(
            8,
            1,
            (s, t) => {
              const p = edge(s, 0);
              p[1] -= 0.055 * t;
              return p;
            },
            0x392736,
            wood,
          );
          for (let a = 0; a < 12; a++) {
            this.lines.line(edge(a / 12, 0), edge((a + 1) / 12, 0), color(0xffb65b));
          }
        }
      }
      if (full && near) {
        for (let k = 0; k <= bays; k++) {
          const s = 0.025 + (0.95 * k) / bays;
          if (k === 0 || k === bays || k === bays / 2) {
            const [px, , pz] = facade(s, base, 0.034);
            this.post(px, base, pz, height, 0.036, stall ? 0x9a3e2d : 0x5c3130);
          } else face(s - 0.017 / width, s + 0.017 / width, base, height, 0.039, lacquer, wood);
        }
      }
      if (full && near) {
        // 斗拱由门柱托至檐底，仰视时不会从立柱和瓦面之间看见天空。
        for (let k = 0; k < 3; k++) {
          const s = 0.045 + 0.455 * k;
          const top = base + height;
          this.skin.tube(
            4,
            6,
            (t) => facade(s, top - 0.19 + 0.184 * t, 0.037 + 0.164 * t),
            (t) => 0.033 + 0.021 * t,
            0x8b4629,
            wood,
          );
          this.skin.tube(
            4,
            5,
            (t) => facade(s + (t - 0.5) * 0.139, top - 0.056 + 0.031 * (t - 0.5) ** 2, 0.129),
            () => 0.037,
            0xb47037,
            gold,
          );
        }
      }
      if (!principal || !near) continue;
      // 每一条提交占据唯一窗格。每层最多三排，空出来的格子保持暗色。
      for (let row = 0; row < rows; row++) {
        const floor = Math.floor(row / 3);
        const rowHeight = (storey - bandHeight * 1.4) / Math.min(3, rows - floor * 3);
        const cy = base + storey * floor + bandHeight * 0.8 + ((row % 3) + 0.5) * rowHeight;
        const hh = Math.min(rowHeight * 0.81, 0.54),
          ww = (0.95 / bays) * 0.75;
        for (let col = 0; col < bays; col++) {
          const id = row * 10 + col + (front ? 6 : 0);
          const cx = 0.025 + (0.95 * (col + 0.5)) / bays;
          const tint = id % 5 === 2 ? 0xff8a36 : id % 3 === 0 ? 0xffbd62 : 0xffdf93;
          face(cx - ww * 0.56, cx + ww * 0.56, cy - hh * 0.57, hh * 1.14, 0.018, 0x201726, wood);
          if (id >= count) continue;
          face(cx - ww * 0.5, cx + ww * 0.5, cy - hh * 0.5, hh, 0.023, tint, paper);
          const p = facade(cx, cy, 0.056);
          this.glow.push(...p, 0xff782e, Math.max(hh, 0.26) * 2.81, id, 0.38);
        }
      }
    }
    const top = base + height;
    this.roof(x, top + 0.045, z, w + 0.44, l + 0.44, Math.min(0.85, w * 0.35), roof, full);
    if (stall) {
      const h2 = top + 1.03;
      for (let i = 0; i < 4; i++) {
        const sign = i < 2 ? 1 : -1;
        this.skin.patch(
          1,
          1,
          (s, t) => [
            x + sign * w * 0.26 * (i % 2 ? 1 : 2 * s - 1),
            top + 0.2 + t * 0.94,
            z + sign * l * 0.26 * (i % 2 ? 1 - 2 * s : 1),
          ],
          0xea8853,
          screen,
        );
      }
      this.roof(x, h2, z, w * 0.76, l * 0.81, 0.62, roof, true);
      this.post(x, h2 + 0.58, z, 0.45, 0.038, bronze);
      const rod = x - side * (w * 0.5 + 0.15);
      this.skin.tube(
        2,
        8,
        (t) => [rod, top - 0.136, z + 0.681 * (t - 0.5)],
        () => 0.023,
        bronze,
        gold,
      );
      for (const dir of [-1, 1]) {
        this.lines.line([rod, top - 0.136, z + 0.194 * dir], [rod, top - 0.222, z + 0.194 * dir], color(0xf4bc79));
        this.lines.line([rod, top + 0.028, z + dir * l * 0.393], [rod, top - 0.19, z + dir * l * 0.393], color(0x724433));
      }
      this.skin.patch(
        8,
        14,
        (s, t) => [
          rod + 0.035 * Math.sin(s * 11) + 0.087 * (1 - t) * Math.sin(3.6 * t),
          top - 0.17 - (1 - t) * 1.48 - 0.052 * Math.sin(s * Math.PI),
          z + 0.49 * (s - 0.5),
        ],
        0xb83226,
        sign,
      );
      for (const left of [-1, 1]) {
        this.lamp([rod, top - 0.285, z + left * l * 0.393], 0.124, 0xf3471a);
      }
    }
  }
}
