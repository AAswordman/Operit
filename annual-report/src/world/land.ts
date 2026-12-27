import {
  DoubleSide,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Uint16BufferAttribute,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type Scene,
  type Texture,
} from 'three';
import type { Preparation } from './preparation.ts';
import { pineGroves } from './pines.ts';
import { atlasTexture, type Imprint } from './atlas.ts';
import type { Uniforms } from './parts.ts';
import { band, chartDepth, phase, river, sheetSpan } from './path.ts';
import { grain } from './sky.ts';

export function heightAt(x: number, d: number) {
  const r = Math.abs(x - river(d));
  const edge = r - 2.45 - 0.17 * Math.cos(d * 0.53) - 0.11 * Math.sin(1.94 * d);
  if (edge <= 0) return 0;
  const q = d + 1.28 * Math.sin(x * 0.52);
  const folds =
    0.29 * Math.sin(0.42 * x + q * 0.32) + 0.19 * Math.cos(q * 0.64 - 0.24 * x) + 0.08 * Math.sin(x * 1.21 + q * 0.77);
  const ridge = 0.68 + 0.25 * Math.sin(q * 0.2 + 0.52 * x) + folds;
  const town = band(d, -4.2, -0.33, 67, 76);
  const rise = (1 - Math.exp(-edge * 0.146)) * (1 - town * (1 - phase(edge, 1.91, 9.44)));
  const foothills = 0.17 * Math.sin(1.27 * x + d * 0.79) + 0.075 * Math.cos(2.8 * d - x);
  return phase(edge, 0, 0.39) * (0.158 + rise * (3.81 + 5.37 * ridge + foothills) + 0.042 * Math.sin(d * 1.6 + x));
}

/** 一份有纹理坐标的三角网格。收拢时为平面航图，展开后对应每一个山峰、岸边与水面点。 */
export function landscape(
  scene: Scene,
  u: Uniforms,
  camera: PerspectiveCamera,
  year: number,
  mirror: Texture,
  prep: Preparation,
) {
  const columns = 166,
    rows = 310;
  const mesh = new PlaneGeometry(1, 1, columns, rows);
  // 封面和海报停留时所有顶点共面，四角能给出完全相同的 UV 插值，避免反复绘制整座山谷。
  const relief = mesh.index;
  const bottom = (columns + 1) * rows;
  const flat = new Uint16BufferAttribute([0, bottom, columns, bottom, bottom + columns, columns], 1);
  const pos = mesh.getAttribute('position');
  const uv = mesh.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const s = (uv.getX(i) - 0.5) * 2;
    const d = uv.getY(i) * 112 - 20;
    const x = s * (12.4 + 31.6 * Math.abs(s) ** 1.6);
    pos.setXYZ(i, x, heightAt(x, d), -d);
  }
  mesh.computeVertexNormals();
  const reflectance = { value: 0 };
  const arrival = { value: 1 };
  const size = new Vector2();
  const boat = new Vector3();
  const opening = { value: 0 };
  const folding = { value: 0 };
  type Artwork = ReturnType<typeof atlasTexture>;
  const printed: { value: Artwork | null } = { value: null };
  let front: Artwork | null = null;
  let back: Artwork | null = null;
  const paper = new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    uniforms: {
      ...u,
      size: { value: size },
      boat: { value: boat },
      opening,
      folding,
      printed,
      arrival,
      reflection: { value: mirror },
      reflectance,
    },
    vertexShader: `
      uniform float opening,folding;
      uniform vec2 size;
      varying vec2 v;
      varying vec3 world, slopeNormal;
      varying float altitude;
      uniform float arrival;
      varying vec4 projected;
      void main(){
        slopeNormal=normal;
        altitude=position.y;
        v=uv;
        vec2 paper=(uv-.5)*size;
        float crease=sin(opening*3.14159);
        float ridges=cos(paper.x*3.2+uv.y*4.)*.24+sin(paper.y*1.8)*.13;
        vec3 start=vec3(paper.x,crease*ridges,11.-paper.y);
        vec3 end=vec3(paper.x,32.+crease*ridges,-${chartDepth.toFixed(1)}-paper.y);
        vec3 full=position+vec3(0.,folding*30.,-folding*235.);
        full.y-=folding*(1.-arrival)*(position.y*.81+3.);
        float extent = opening * opening;
        // 山脊先从纸的远端折起。靠近船头的折线稍后放开，避免纹理骤然被拉向地平线。
        float lift = sin(3.14159*extent)*sin(uv.y*5.8+uv.x)*smoothstep(.2,.9,uv.y);
        world=mix(mix(start,end,folding),full,extent);
        world.y+=1.45*lift;
        projected=projectionMatrix*viewMatrix*vec4(world,1.);
        gl_Position=projected;
      }`,
    fragmentShader: `
      uniform float opening, folding, uTime, uStory, uAspect;
      uniform vec3 uFog, boat;
      uniform sampler2D printed;
      varying vec2 v;
      varying vec3 world;
      varying float altitude;
      uniform float arrival;
      ${grain}
      varying vec3 slopeNormal;
      varying vec4 projected;
      uniform sampler2D reflection;
      uniform float reflectance;

      vec3 rock(vec3 normal,float y,float day){
        vec2 q=world.xz*.51+vec2(.58,-.29)*y;
        float hills=noise(q)*.54+noise(q*2.46)*.29+noise(q*6.01)*.17;
        float seam=noise(q*vec2(8.4,2.1)+hills*2.);
        float diffuse=clamp(.23+dot(normal,normalize(vec3(-.65,.56,-.52)))*.65,0.,1.);
        vec3 low=vec3(.042,.10,.167);
        vec3 jade=vec3(.096,.31,.307);
        vec3 col=mix(low,jade,diffuse*.68+hills*.25);
        col*=.77+.23*normal.y+.16*(seam-.5);
        col+=vec3(.28,.21,.124)*day*smoothstep(.38,.88,diffuse)*(hills+.23);
        col=mix(col,vec3(.43,.58,.58),smoothstep(3.1,12.9,y)*(.36+diffuse*.52));
        float contour=y*1.91+.06*seam;
        float line=abs(fract(contour)-.5);
        float width=fwidth(contour);
        float carved=(1.-smoothstep(.009,.024+width,line))*(1.-smoothstep(.07,.46,width));
        col+=vec3(.53,.46,.21)*carved*.117;
        float cloud=smoothstep(.47,.84,noise(world.xz*vec2(.17,.41)+vec2(uTime*.013,0.)));
        col=mix(col,uFog,(.095+.35*cloud)*exp(-.39*abs(y-2.1))*smoothstep(2.,15.,length(cameraPosition-world)));
        return col;
      }

      vec3 water(vec2 p,float day,float dist){
        vec2 swell=vec2(.19*uTime,-.146*uTime);
        float slow=noise(p*vec2(1.57,3.86)+swell);
        float mid=noise(p*vec2(3.6,12.2)-swell*1.67+slow);
        float chop=noise(p*vec2(12.,35.)+swell*2.24+mid*.82);
        float wave=slow*.39+mid*.43+chop*.18;
        vec2 screen=projected.xy/projected.w*.5+.5;
        vec2 offset=vec2((mid-.5)*.021,(wave-.5)*.067)*min(1.,7./dist);
        vec4 image=texture2D(reflection,screen+offset);
        vec3 view=normalize(cameraPosition-world);
        float fresnel=pow(1.-clamp(view.y,0.,1.),3.);
        vec3 base=mix(vec3(.02,.098,.148),vec3(.088,.342,.345),day*.33+wave*.34);
        vec3 haze=mix(vec3(.20,.184,.277),vec3(.65,.73,.661),day*.66);
        vec3 col=mix(base,haze,.13+fresnel*.52);
        float sunX=.5+(.09+.036*sin(uStory*1.35))/uAspect;
        float path=exp(-abs(screen.x-sunX+offset.y*1.64)*uAspect*21.);
        float fire=smoothstep(.44,.81,wave+.16*(chop-.5));
        col+=vec3(.94,.61,.33)*path*(.29+.71*fire)*(.34+fresnel*.91);
        float k=(.55+.26*fresnel)*reflectance;
        // 镜像是预乘颜色，透明部分保留天光，窗与檐线随水波打碎。
        col=col*(1.-image.a*k)+image.rgb*k*vec3(.92,.96,1.);
        col+=vec3(.77,.43,.18)*pow(image.r,3.)*reflectance*(.38+.64*fire);
        col+=vec3(.38,.53,.56)*smoothstep(.74,.97,chop)*(.06+.15*fire);
        vec2 delta=p-boat.xz;
        float along=delta.y;
        float crossWake=abs(delta.x+.038*sin(delta.y*2.));
        float wakeX=crossWake-.119-.334*along+.077*(wave-.5);
        float foam=exp(-34.*abs(wakeX))+.43*exp(-39.*abs(wakeX-.123));
        float wet=1.-smoothstep(.17,1.13,boat.y);
        float lengthMask=smoothstep(-.05,.23,along)*(1.-smoothstep(.34,2.31,along));
        float shadow=exp(-dot(delta*vec2(2.5,5.2),delta*vec2(2.5,5.2)));
        col*=1.-.46*shadow*wet;
        col+=vec3(.55,.73,.67)*wet*foam*lengthMask*(.098+.42*fire);
        col+=vec3(.98,.37,.044)*wet*exp(-length(delta*vec2(2.5,2.1)))*(.113+.29*fire);
        return col;
      }

      void main(){
        vec3 sheet=texture2D(printed,v,-.618).rgb;
        if(opening<=.01){
          gl_FragColor=vec4(sheet+(hash(gl_FragCoord.xy)-.5)*.032,1.);
          return;
        }
        vec3 n=normalize(slopeNormal);
        float dist=distance(cameraPosition,world);
        float y=altitude;
        float day=1.-smoothstep(1.42,3.98,uStory)+smoothstep(16.,17.5,uStory);
        vec3 valley;
        if(y<=.001)valley=water(world.xz,day,dist);
        else{
          valley=rock(n,y,day);
          if(y<.081)valley=mix(water(world.xz,day,dist),valley,smoothstep(.001,.081,y));
        }
        valley=mix(valley,uFog,smoothstep(3.,43.,dist)*.976);
        float shine=1.-smoothstep(.0,.048,abs(v.y+.38*v.x-.14-1.4*opening));
        sheet+=shine*vec3(.18,.13,.053);
        float wetInk=noise(v*vec2(41.,27.))*.045;
        // 纸张收拢后再显影，避免海报数字仍在半展开的山体上时就被放大到整个视口。
        float stroke=sin(opening*3.14159)*((v.y-.52)*.31+wetInk);
        float reveal=mix(smoothstep(.095,.53,opening+stroke),smoothstep(.032,.218,opening+.36*stroke),folding);
        vec3 col=mix(sheet,valley,reveal);
        col+=(hash(gl_FragCoord.xy)-.5)*.035;
        float horizon=1.-max(smoothstep(.768,.993,v.y),smoothstep(32.,58.,dist))*smoothstep(.64,.94,opening);
        if(horizon<.001)discard;
        gl_FragColor=vec4(col,arrival*horizon);
      }`,
  });
  const terrain = new Mesh(mesh, paper);
  terrain.frustumCulled = false;
  terrain.renderOrder = -40;
  scene.add(terrain);
  let stamp: Imprint | null = null;
  let closing = false;
  let ratio = 0;
  function prepare() {
    front?.dispose();
    front = atlasTexture(ratio, year, null);
    if (stamp !== null) {
      back?.dispose();
      back = atlasTexture(ratio, year, stamp);
    }
    printed.value = closing ? back : front;
  }

  const forest = prep.plan(0.62, 5.48, () => {
    const grove = pineGroves(u, year, heightAt);
    scene.add(grove.trees);
    return grove;
  });
  return {
    boat,
    size,
    resize(margin: number) {
      const { width, height } = sheetSpan(camera, margin);
      size.set(width, height);
      if (Math.abs(ratio - width / height) > 0.002) {
        ratio = width / height;
        prepare();
      }
    },
    print(data: Imprint) {
      stamp = data;
      if (ratio === 0) return;
      back?.dispose();
      back = atlasTexture(ratio, year, data);
      if (closing) printed.value = back;
    },
    dispose() {
      forest.created?.texture.dispose();
      front?.dispose();
      back?.dispose();
    },
    frame(t: number) {
      const second = t > 10;
      terrain.visible = t < 5.75 || t > 16.25;
      if (terrain.visible && closing !== second) {
        closing = second;
        printed.value = second ? back : front;
      }
      folding.value = second ? 1 : 0;
      arrival.value = second ? phase(t, 16.25, 16.89) : 1;
      opening.value = second ? 1 - phase(t, 17.04, 17.97) : phase(t, 0.08, 0.8);
      const indices = opening.value === 0 ? flat : relief;
      if (mesh.index !== indices) mesh.setIndex(indices);
      reflectance.value = band(t, 0.61, 0.87, 4.12, 4.43);
      const grove = forest.at(t);
      if (grove !== null) grove.trees.visible = t >= 0.62 && t < 5.48;
    },
  };
}
