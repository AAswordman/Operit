import { DoubleSide, Mesh, ShaderMaterial } from 'three';
import type { Uniforms, XYZ } from './parts.ts';
import { TAU } from './path.ts';
import { grain } from './sky.ts';
import { Surface } from './surface.ts';

export const polished = 0,
  engraved = 1,
  enamel = 2,
  gem = 3,
  knurled = 4,
  dark = 5,
  guilloche = 6;
export const brass = 0xd79a55,
  gilt = 0xffce82,
  blued = 0x25475a,
  burnt = 0x93411e;

export function polar(a: number, r: number, z: number): XYZ {
  return [r * Math.cos(a), r * Math.sin(a), z];
}

/** 以镜头空间里的长条柔光、背面天光与负补光构造金属和玻璃共用的反射环境。 */
export const studio = `
float stripLight(float d,float width,float blur){
  return 1.-smoothstep(width,width+blur,abs(d));
}
vec3 studioLight(vec3 r,float blur){
  float horizon=.45+.42*r.y;
  float left=r.x+.18*r.y+.24*r.z;
  float key=stripLight(left+.31,.084,.06+blur);
  float fill=stripLight(left-.62,.041,.055+blur);
  float base=stripLight(r.y-.32*r.x+.57,.05,.16+blur);
  float edge=stripLight(r.y+.21*r.x-.72,.061,.056+blur);
  float slash=stripLight(r.y+.44*r.x-.15,.008,.026+blur*.27);
  vec3 col=mix(vec3(.064,.038,.043),vec3(.38,.53,.72),horizon);
  col*=.47+.48*smoothstep(-.57,.68,r.z);
  col+=vec3(1.38,1.21,.98)*(key+.23*slash)*(.22+.78*smoothstep(-.86,.34,r.y));
  col+=vec3(.55,.93,1.33)*fill*(.71+.29*r.z);
  col+=vec3(1.05,.52,.23)*base+vec3(.96,.95,.86)*edge;
  return col;
}
`;

export function metalObject(s: Surface, u: Uniforms) {
  return new Mesh(
    s.geometry(),
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { ...u, uOpacity: { value: 1 } },
      vertexShader: `
      attribute vec3 tint;
      attribute float finish;
      varying vec3 ink, local, facing, eye;
      varying vec2 st;
      varying float kind;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        eye=-view.xyz;
        local=position;
        facing=normalMatrix*normal;
        st=uv;
        ink=tint;
        kind=finish;
        gl_Position=projectionMatrix*view;
      }`,
      fragmentShader: `
      uniform float uOpacity;
      varying vec3 ink, local, facing, eye;
      varying vec2 st;
      varying float kind;
      ${grain}
      ${studio}
      float cutLine(float v,float w){
        float aa=.51*fwidth(v)+.0001;
        return (1.-smoothstep(w-aa,w+aa,abs(fract(v+.5)-.5)))*(1.-smoothstep(.34,.74,aa));
      }
      void main(){
        vec3 n=normalize(facing), v=normalize(eye);
        if(dot(n,v)<0.) n=-n;
        vec3 r=reflect(-v,n);
        float facingEye=clamp(dot(v,n),0.,1.);
        float rim=pow(1.-facingEye,3.);
        float key=dot(n,normalize(vec3(-.42,.67,.84)));
        float rad=length(local.xy);
        float grain1=noise(vec2(172.*rad,local.z*4.3))-.5;
        float grain2=hash(floor((local.xy+local.z*vec2(.5,1.))*247.))-.5;
        float brush=.15*grain1+.068*grain2;
        vec3 tint=ink;
        float gloss=.087;
        float shade=1.;
        if(kind>.5 && kind<1.5){
          // 车花与沿转轴的同心蚀刻。屏幕导数抑制缩小时细槽的摩尔纹。
          float wave=sin(st.x*6.283185*30.)*.29+.5;
          float crosshatch=cutLine(3.*st.y+wave,.072)+cutLine(3.*st.y-wave,.049);
          float groove=cutLine(st.y*9.,.118);
          shade=.91-.32*crosshatch-.19*groove;
          shade+=.22*cutLine(st.y*9.+.25,.047);
          gloss=.19;
        }else if(kind>1.5 && kind<2.5){
          gloss=.036;
          brush=grain2*.026;
        }else if(kind>2.5 && kind<3.5){
          gloss=.006;
          shade=1.28;
          brush=0.;
        }else if(kind>3.5 && kind<4.5){
          float strut=cutLine(124.*st.x,.148);
          shade=.83-.36*strut+.39*cutLine(124.*st.x+.22,.084);
          gloss=.17;
        }else if(kind>4.5 && kind<5.5){
          gloss=.23;
          shade=.53;
        }
        vec3 env=studioLight(r,gloss);
        float sun=.4+.27*key+.17*smoothstep(-.8,.76,n.y);
        // 车削面沿切向拉开高光，正对相机的面也有明暗变化。
        float sweep=dot(normalize(local.xy+vec2(.0001)),vec2(.78,.626));
        float satin=pow(abs(sweep),6.);
        vec3 spec=mix(tint,vec3(1.,.922,.746),.25+.64*rim);
        vec3 col=tint*(sun+brush+.22*satin)+spec*env*(.62+.27*rim);
        col+=vec3(.29,.16,.061)*rim;
        if(kind>1.5 && kind<2.5){
          col=tint*(.76+.37*key+.25*satin)+env*(.072+.41*rim);
        }
        if(kind>2.5 && kind<3.5){
          vec3 ray=refract(-v,n,.62);
          vec2 vein=local.xz*35.+local.y*12.1+ray.xy*3.2;
          float grain=noise(vein)*.68+noise(vein*4.76)*.32;
          float cloud=noise(vec2(vein.x*.94-vein.y,vein.y*3.72)+grain);
          float facet=pow(max(0.,dot(r,normalize(vec3(-.42,-.42,.79)))),14.);
          float glint=pow(max(0.,dot(r,normalize(vec3(.29,.64,.77)))),63.);
          col=tint*(.137+.49*abs(r.y)+.392*rim+.42*grain+.33*cloud+1.14*facet);
          col+=tint*vec3(.47,.73,1.)*pow(max(0.,grain),4.);
          col+=vec3(.16,.25,.32)*env*env+vec3(.97,1.,.94)*.91*glint;
          col*=.81+.24*smoothstep(.15,.84,grain);
        }
        if(kind>5.5){
          float radius=length(local.xz);
          float angle=atan(local.z,local.x);
          float engine=radius*19.4+.51*cos(16.*angle);
          float petals=cutLine(engine,.047)+cutLine(engine-1.02*cos(16.*angle),.047);
          float fine=cutLine(77.*radius+.167*sin(32.*angle),.088);
          col=tint*(.64+.23*sin(16.*angle+radius*6.)+.21*fine);
          col+=vec3(.79,.49,.18)*(.235*petals+.114*fine)+.106*env;
        }
        col*=shade;
        col=col/(.94+.245*col);
        gl_FragColor=vec4(col,uOpacity);
      }`,
    }),
  );
}

/** 绕 Z 轴的表面和圆线，使用于机芯、刻度圈和轴帽。 */
export class Turning extends Surface {
  band(a: number, b: number, z: number, dz: number, hex: number, finish = polished, segments = 128) {
    this.patch(segments, 1, (s, t) => polar(TAU * s, a + (b - a) * t, z + dz * t), hex, finish, true);
  }

  bead(r: number, z: number, tube: number, tint: number, steps = 112) {
    this.patch(
      steps,
      8,
      (s, t) => polar(TAU * s, r + tube * Math.cos(t * TAU), z + tube * Math.sin(t * TAU)),
      tint,
      polished,
      true,
    );
  }

  stud(x: number, y: number, z: number, r: number, hex: number, finish: number, segments = 18) {
    this.patch(
      segments,
      6,
      (s, t) => {
        const d = r * Math.cos(t * 1.57077);
        return [x + d * Math.cos(s * TAU), y + d * Math.sin(s * TAU), z + r * 0.62 * Math.sin(t * 1.57077)];
      },
      hex,
      finish,
      true,
    );
  }
}
