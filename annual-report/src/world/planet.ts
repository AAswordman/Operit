import {
  AdditiveBlending,
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { color, type Uniforms, type XYZ } from './parts.ts';
import { grain } from './sky.ts';

const globeVertex = `
  varying vec3 p,n,view;
  void main(){
    vec4 v=modelViewMatrix*vec4(position,1.);
    p=normalize(position);
    n=normalMatrix*normal;
    view=-v.xyz;
    gl_Position=projectionMatrix*v;
  }`;

const weather = `
  uniform vec3 pigment, plane;
  uniform float uTime,uStory,kind,focus;
  varying vec3 p,n,view;
  ${grain}
  float field(vec3 p){
    return noise(p.xy+p.z*.781)*.43+noise(p.yz+p.x*1.174)*.32+noise(p.zx-p.y*.438)*.25;
  }
  float clouds(vec3 s){
    float a=field(s);
    float b=field(s*2.07+a*.67);
    float c=field(s*4.31+b*.85);
    return .41*a+.34*b+.25*c;
  }
  vec3 marble(vec3 s){
    float shift=field(s*4.)-.5;
    vec2 eye=vec2(s.x-.28,s.y+.16)*vec2(.74,1.43);
    float storm=exp(-dot(eye,eye)*28.)*smoothstep(0.,.61,s.z);
    float lat=s.y+shift*.074+cos(s.x*8.3+s.z*7.)*.012;
    lat+=storm*sin(1.+eye.x*13.-eye.y*14.)*.115;
    float mist=clouds(vec3(s.x*5.,lat*39.,s.z*4.));
    float belt=.5+.25*sin(lat*23.+.13)+.24*sin(lat*12.+.8*mist);
    float high=.52+.48*sin(lat*81.+2.6*mist+shift);
    vec3 col=mix(vec3(.048,.223,.346),pigment,belt);
    col=mix(col,vec3(.95,.876,.734),smoothstep(.71,.96,high*.19+belt*.44+mist*.54));
    col*=.77+.29*mist+.17*high;
    float core=exp(-dot(eye,eye)*119.)*smoothstep(0.,.81,s.z);
    return mix(col,vec3(.94,.621,.379),.63*core);
  }
  vec3 ocean(vec3 s){
    float continent=clouds(s*3.61+1.23);
    float shore=smoothstep(.492,.563,continent);
    vec3 col=mix(vec3(.027,.215,.316),vec3(.029,.57,.618),smoothstep(.36,.56,continent));
    col=mix(col,vec3(.23,.601,.465)+.19*field(s*17.),shore);
    float vapour=clouds(s*8.+vec3(uTime*.067,.48*noise(s.xy*5.),0.));
    col=mix(col,vec3(.83,.96,.92),smoothstep(.56,.71,vapour)*.92);
    return mix(col,vec3(.87,.96,.93),smoothstep(.74,.97,abs(s.y)));
  }
  vec3 amber(vec3 s){
    float marble=clouds(s*4.);
    float wind=noise(s.xy*13.+marble*4.);
    float ridges=sin(s.y*63.+.83*wind+marble*5.);
    return mix(vec3(.512,.144,.07),vec3(1.,.81,.44),smoothstep(.31,.8,marble+.072*ridges+.11*wind));
  }
  void main(){
    vec3 N=normalize(n), V=normalize(view);
    vec3 local=normalize(p);
    float a=uTime*.043+(uStory-10.)*1.34+kind;
    vec3 s=local;
    s.xz=mat2(cos(a),sin(a),-sin(a),cos(a))*s.xz;
    vec3 albedo=kind<.5?marble(s):kind<1.5?ocean(s):amber(s);
    vec3 sun=normalize(vec3(-.59,.83,.46));
    float key=dot(local,sun);
    float d=-dot(local,plane)/dot(plane,sun);
    float r=length(local+sun*d);
    float shadow=step(0.,d)*smoothstep(1.17,1.26,r)*(1.-smoothstep(1.48,1.56,r));
    float c=clamp(dot(N,V),0.,1.);
    float limb=pow(1.-c,2.23);
    vec3 col=albedo*(.093+1.13*smoothstep(-.18,.96,key))*(1.-.42*shadow);
    col+=vec3(.019,.051,.104)+pigment*pow(max(0.,dot(local,normalize(vec3(.84,-.31,-.54)))),3.)*.21;
    col+=pigment*limb*(.56+.34*focus+.38*key);
    col+=vec3(1.,.79,.54)*pow(clamp(dot(local,normalize(vec3(-.64,.73,.26))),0.,1.),15.)*.51;
    col+=.025*(hash(gl_FragCoord.xy)-.5);
    gl_FragColor=vec4(col,1.);
  }`;

/** 星环平面、投在星球上的环影和被星球挡住的环带使用同一条光线。 */
export function planet(u: Uniforms, centre: XYZ, radius: number, hex: number, index: number) {
  const slope = 0.58 + index * 0.57;
  const tilt = [0.341, 0.279, 0.409][index];
  const plane = new Vector3(-Math.sin(slope) * tilt, 1, -Math.cos(slope) * tilt).normalize();
  const pigment = { value: new Vector3(...color(hex)) };
  const focus = { value: 0 };
  const uniforms = { ...u, pigment, focus, plane: { value: plane }, kind: { value: index } };
  const system = new Group();
  system.position.set(...centre);
  system.scale.setScalar(radius);
  const globe = new Mesh(
    new SphereGeometry(1, 96, 64),
    new ShaderMaterial({
      uniforms,
      vertexShader: globeVertex,
      fragmentShader: weather,
    }),
  );
  const halo = new Mesh(
    new SphereGeometry(1.077, 80, 40),
    new ShaderMaterial({
      uniforms,
      vertexShader: globeVertex,
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending,
      fragmentShader: `
      varying vec3 n,view;
      uniform vec3 pigment;
      uniform float focus;
      void main(){
        float rim=abs(dot(normalize(n),normalize(view)));
        float haze=smoothstep(.01,.364,rim);
        gl_FragColor=vec4(pigment,pow(haze,2.5)*(.275+.34*focus));
      }`,
    }),
  );
  const ring = new Mesh(
    new RingGeometry(1.16, 1.61, 160),
    new ShaderMaterial({
      uniforms,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform vec3 plane;
      varying vec3 location;
      varying float r;
      void main(){
        r=length(position.xy);
        location=vec3(position.x,-dot(plane.xz,position.xy)/plane.y,position.y);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(location,1.);
      }`,
      fragmentShader: `
      uniform vec3 pigment;
      uniform float focus;
      varying vec3 location;
      varying float r;
      void main(){
        vec3 sun=normalize(vec3(-.59,.83,.46));
        float side=dot(location,sun);
        float shade=smoothstep(.89,1.09,length(location-sun*min(0.,side)));
        float stripe=sin(172.*r)*.14+sin(391.*r+1.)*.069;
        float dust=.405+stripe+.253*smoothstep(1.38,1.49,r);
        float gap=smoothstep(.017,.029,abs(r-1.39));
        float fade=smoothstep(1.16,1.246,r)*(1.-smoothstep(1.533,1.61,r));
        float rim=1.-smoothstep(.002,.014,abs(r-1.566));
        vec3 col=mix(pigment,vec3(1.,.9,.71),smoothstep(1.23,1.86,r))*(.47+.51*shade);
        gl_FragColor=vec4(col,(dust*gap*fade+rim*.45)*(.53+.49*focus));
      }`,
    }),
  );
  system.add(globe, halo, ring);
  const orbit = (angle: number, distance: number): XYZ => [
    centre[0] + distance * Math.cos(angle),
    centre[1] + distance * Math.sin(angle + slope) * tilt,
    centre[2] + distance * Math.sin(angle),
  ];
  return { system, orbit, focus };
}
