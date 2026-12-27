import { Mesh, PlaneGeometry, ShaderMaterial, type PerspectiveCamera, type Scene } from 'three';
import { band, clamp, lerp, phase } from './path.ts';
import type { Uniforms } from './parts.ts';

export const grain = `
float hash(vec2 p){
  vec3 p3=fract(vec3(p.xyx)*.1031);
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}`;

export function atmosphere(scene: Scene, u: Uniforms, camera: PerspectiveCamera) {
  const horizon = { value: 0.48 };
  const space = { value: 0 };
  const night = { value: 0 };
  const m = new ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    uniforms: { ...u, horizon, space, night },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader: `
      varying vec2 v;
      uniform float uTime,uStory,uAspect,uLight,uGrove,horizon,space,night;
      uniform vec3 uFog;
      ${grain}
      void main(){
        vec2 p=(v-.5)*vec2(uAspect,1.);
        float h=v.y-horizon;
        float light=uLight*.62+.38;
        vec3 high=mix(vec3(.032,.115,.204),vec3(.017,.03,.099),night);
        vec3 col=mix(high,uFog,exp(-max(0.,h)*4.1));
        vec2 sun=p-vec2(.09+.036*sin(uStory*1.35),horizon-.5+.096);
        float d=length(sun);
        vec2 uv=vec2(p.x*4.4+uTime*.015,h*19.);
        float cloud=noise(uv)*.63+noise(uv*2.7)*.37;
        col+=vec3(.63,.28,.104)*smoothstep(.56,.85,cloud)*exp(-abs(h)*4.)*.4;
        col+=vec3(1.,.48,.14)*exp(-d*6.)*.69;
        float solar=1.-smoothstep(5.88,6.73,uStory)+smoothstep(8.6,10.95,uStory)-smoothstep(11.24,12.12,uStory);
        vec3 gold=vec3(1.,.8,.46)+sun.y*vec3(.04,1.8,2.13);
        float etching=sin((sun.y+.13)*842.)*.016*step(.0,sun.y);
        col=mix(col,gold+etching,(1.-smoothstep(.081,.082,d))*solar);
        col+=vec3(.72,.37,.14)*.31*exp(-32.*abs(h-.109))*cloud;
        col=mix(col,vec3(.046,.21,.272),smoothstep(.0,.52,-h)*.91);
        float rays=pow(abs(sin(atan(sun.y,sun.x)*64.)),12.);
        col+=rays*(1.-smoothstep(.086,.155,d))*smoothstep(.084,.091,d)*.164;
        col+=vec3(.84,.57,.26)*solar*.23*(1.-smoothstep(.0003,.0016,abs(d-.102)));
        float cycle=smoothstep(6.25,7.1,uStory)*(1.-smoothstep(8.1,8.96,uStory));
        float wave=.14*sin(p.x*6.5+uStory*2.1)+.03*cos(p.x*11.-uTime*.071);
        vec3 dawn=mix(vec3(.14,.255,.34),vec3(.88,.64,.424),(1.-smoothstep(-.24,.4,p.y+wave)));
        col=mix(col,dawn+.092*cloud,cycle);
        float swell=sin(5.*p.x+uStory*.3)*.14+sin(2.*p.x)*.25;
        vec2 a=vec2(p.x,p.y+swell);
        float wisp=noise(3.5*a+vec2(.1*uStory,.044*uTime))*.77+noise(a*11.)*.23;
        vec3 nebula=vec3(.022,.046,.104)+vec3(.032,.33,.46)*exp(-abs(a.y)*3.)*wisp;
        nebula+=vec3(.40,.112,.27)*pow(max(0.,wisp),3.)*exp(-abs(p.y-.18)*4.);
        col=mix(col,nebula,space);
        // 桌面与星空共用尘粒，仰角升高时消失的地平线后面仍然有远星。
        vec2 stars=p*86.+vec2(uStory*1.3,uStory*.5);
        vec2 id=floor(stars);
        vec2 pt=fract(stars)-.5;
        float seed=hash(id);
        float lamp=step(.915,seed)*exp(-dot(pt,pt)*330.);
        col+=vec3(1.,.88,.68)*lamp*(.38+.32*sin(uTime*1.2+seed*96.))*(.3+.7*space);
        if(uGrove>.001){
          float wide=smoothstep(.92,1.63,uAspect);
          vec2 m=vec2((v.x-.5)*uAspect,v.y);
          vec2 moon=vec2((.34-.087*wide)*uAspect,.702+.084*wide);
          vec2 lunar=m-moon;
          float glow=length(lunar);
          float lakeY=.34+.052*wide;
          float t=m.y-lakeY;
          vec3 dusk=mix(vec3(.014,.028,.087),vec3(.12,.192,.38),exp(-abs(t)*4.96));
          float sweep=.94*m.x+.021*uTime;
          vec2 drift=vec2(sweep,m.y*3.03+.63*cos(m.x*3.9+uStory*.68));
          float veil=noise(drift*2.4)*.6+.29*noise(drift*6.1)+.11*noise(drift*15.);
          dusk+=vec3(.091,.123,.222)*exp(-4.2*abs(t-.125))*veil;
          dusk+=vec3(.045,.237,.263)*exp(-15.*abs(t+.015+.08*sin(3.8*m.x)))*(.43+veil);
          dusk+=vec3(.47,.221,.29)*exp(-15.*abs(t-.083+.073*cos(5.45*m.x)))*veil;
          dusk+=vec3(.21,.431,.541)*exp(-abs(t)*26.)*(veil+.29);
          float orbit=length(lunar+vec2(.011,-.006));
          float crescent=(1.-smoothstep(.022,.0235,glow))*smoothstep(.021,.023,orbit);
          dusk+=vec3(.992,.842,.582)*crescent+vec3(.81,.584,.29)*.22*exp(-glow*24.);
          dusk+=vec3(.71,.48,.26)*.38*(1.-smoothstep(.0001,.001,abs(glow-.03)));
          vec2 grid=m*57.;
          vec2 starId=floor(grid);
          float seed=hash(starId);
          vec2 star=fract(grid)-.5+.62*(vec2(seed,hash(starId+5.3))-.5);
          dusk+=vec3(.81,.91,1.)*step(.72,seed)*exp(-dot(star,star)*407.)*(.52+.32*sin(seed*128.+uTime));
          for(int i=0;i<4;i++){
            float k=float(i);
            float x=m.x*8.+k*6.81+.13*uStory;
            float ridges=noise(vec2(x,2.*k))*.069+noise(vec2(x*3.,k))*.023+noise(vec2(x*14.,1.+k))*.009;
            float cliff=(ridges+.024)*smoothstep(.0,.27,abs(m.x-.07*wide))-.029*k;
            float mountain=1.-smoothstep(cliff-.003,cliff+.001,t);
            vec3 pigment=mix(vec3(.124,.231,.362),vec3(.014,.066,.125),k/3.);
            dusk=mix(dusk,pigment+vec3(.107,.245,.253)*.39*exp(-32.*abs(t+.02*k)),mountain*.91);
          }
          dusk=mix(vec3(.011,.033,.08),dusk,smoothstep(.02,.294,m.y));
          col=mix(col,dusk,uGrove);
        }
        float desk=max(1.-smoothstep(.12,.63,uStory),smoothstep(17.35,17.94,uStory));
        float r=length(p*vec2(.97,1.1));
        float ring=abs(fract(r*16.+.1*sin(atan(p.y,p.x)*7.+uTime*.12))-.5);
        vec3 velvet=vec3(.018,.043,.081)+vec3(.09,.26,.262)*exp(-r*2.4)+vec3(.31,.17,.05)*wisp*.31;
        velvet+=vec3(.64,.46,.22)*.23*(1.-smoothstep(.001,.022,ring))*smoothstep(.24,.6,r);
        vec2 glintGrid=p*8.25;
        vec2 local=fract(glintGrid)-.5;
        float bits=hash(floor(glintGrid));
        local+=.56*(vec2(bits,fract(bits*823.))-.5);
        float spark=max(exp(-abs(local.x)*222.-abs(local.y)*23.),exp(-abs(local.y)*191.-abs(local.x)*42.));
        velvet+=vec3(.97,.75,.48)*step(.82,bits)*(.55+.32*sin(uTime+bits*54.))*(spark+.31*exp(-dot(local,local)*174.));
        col=mix(col,velvet+.8*lamp,desk);
        col*=1.-.48*smoothstep(.24,.88,length((v-.5)*vec2(.78,1.)));
        col+=(hash(gl_FragCoord.xy)-.5)*.033;
        gl_FragColor=vec4(col*mix(.91,1.,light),1.);
      }`,
  });
  const sky = new Mesh(new PlaneGeometry(2, 2), m);
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);
  return (t: number) => {
    const pitch = clamp(camera.rotation.x, -1.13, 1.13);
    horizon.value = 0.5 - Math.tan(pitch) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    space.value = Math.max(
      band(t, 3.85, 4.97, 6.12, 6.73),
      band(t, 8, 9.05, 10.18, 10.98),
      band(t, 11.15, 12, 16.42, 17.38),
      1 - phase(t, 0.21, 0.76),
    );
    night.value = band(t, 1.24, 3.85, 6.22, 6.85);
    const warm = 1 - space.value;
    const pink = band(t, 2.25, 3.5, 3.8, 4.7);
    const fog = u.uFog.value;
    fog.set(
      lerp(0.048, 0.77 - pink * 0.22, warm),
      lerp(0.106, 0.68 - pink * 0.33, warm),
      lerp(0.19, 0.544 - pink * 0.04, warm),
    );
  };
}
