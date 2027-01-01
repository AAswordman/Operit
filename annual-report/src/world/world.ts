import { PerspectiveCamera, Scene, Vector3, WebGLRenderer, type Texture } from 'three';
import type { ProjectReport, UserReport } from '../data/types.ts';
import { theater } from '../film/theater.ts';
import { crossings, type Observations } from '../story/numbers.ts';
import { bazaar } from './bazaar.ts';
import { city } from './city.ts';
import { diary, tokenCurrent } from './current.ts';
import { origami } from './fold.ts';
import { landscape } from './land.ts';
import { firstLetter } from './letter.ts';
import { makeUniforms, type Uniforms } from './parts.ts';
import { shoot } from './path.ts';
import { Preparation } from './preparation.ts';
import { riverReflection } from './reflections.ts';
import { atmosphere } from './sky.ts';
import { heavens } from './stars.ts';
import { memoryTree } from './tree.ts';
import { yearRings } from './rings.ts';
import { echoes, hourglass } from './work.ts';

function personalWorld(
  prep: Preparation,
  scene: Scene,
  u: Uniforms,
  camera: PerspectiveCamera,
  project: ProjectReport,
  report: UserReport,
  mirror: Texture,
) {
  const letter = report.firstMessage !== null ? prep.plan(6.82, 8.52, () => firstLetter(scene, u, report)) : null;
  const tokens = report.tokens.total > 0 ? prep.plan(7.88, 10.7, () => tokenCurrent(scene, u, report)) : null;
  const diaryWorld = report.activity.activeDays > 0 ? prep.plan(10.18, 12.77, () => diary(scene, u, report)) : null;
  const words =
    report.messages.user > 0 || report.tools.total > 0 ? prep.plan(11.75, 14.74, () => echoes(scene, u, report)) : null;
  const glass = report.aiWork.durationMs > 0 ? prep.plan(14.115, 15.99, () => hourglass(scene, u, report)) : null;
  const tree = report.memoryMap.stars.length > 0 ? memoryTree(scene, u, camera, report, prep, mirror) : null;
  const shared = crossings(project, report);
  const rings = shared.length ? prep.plan(16.23, 17.49, () => yearRings(scene, u, report, shared)) : null;
  const meeting = { entries: shared, index: 0 };
  return {
    tree,
    meeting,
    get rings() {
      return rings === null ? null : rings.get();
    },
    dispose() {
      glass?.created?.dispose();
    },
    get tokens() {
      return tokens === null ? null : tokens.get();
    },
    get diaryWorld() {
      return diaryWorld === null ? null : diaryWorld.get();
    },
    paint(t: number, time: number, delta: number, reduced: boolean) {
      letter?.at(t)?.(t, time);
      tokens?.at(t)?.frame(t);
      diaryWorld?.at(t)?.frame(t);
      words?.at(t)?.(t, time);
      glass?.at(t)?.paint(t, time);
      tree?.frame(t, time, delta, reduced);
      rings?.at(t)?.frame(t, delta, reduced, meeting.index);
    },
  };
}

/** 整条航线只有一个 WebGL 上下文、一个场景和一台透视相机。 */
export function createWorld(host: HTMLElement, project: ProjectReport, records: Observations) {
  const renderer = new WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'world';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);
  const cutouts = theater(renderer);
  const scene = new Scene();
  const prep = new Preparation();
  const camera = new PerspectiveCamera(53, 1, 0.045, 145);
  const u = makeUniforms();
  const sky = atmosphere(scene, u, camera);
  const reflection = riverReflection(renderer, scene, camera, u);
  const harbor = prep.plan(0.45, 5.63, () => city(scene, u, project));
  const land = landscape(scene, u, camera, project.year, reflection.target.texture, prep);
  const port = prep.plan(2.05, 5.01, () => bazaar(scene, u, project));
  const boat = origami(scene, u, camera, land.boat, land.size);
  const stars = heavens(scene, u, project, records);
  const scratch = new Vector3();
  let personal: ReturnType<typeof personalWorld> | null = null;
  let pxHeight = 0;
  let viewportHeight = 0;
  const display = {
    canvas,
    ready: cutouts.ready,
    stars,
    land,
    camera,
    get landmarks() {
      return harbor.get().landmarks;
    },
    get personal() {
      return personal;
    },
    add(report: UserReport) {
      personal = personalWorld(prep, scene, u, camera, project, report, reflection.target.texture);
      if (report.github !== null) {
        const owner = records.identity(report.github.login);
        if (owner !== null) stars.focus(owner.rank);
      }
    },
    resize(w: number, h: number) {
      const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(1_720_000 / (w * h)));
      renderer.setDrawingBufferSize(w, h, ratio);
      viewportHeight = h;
      pxHeight = h * ratio;
      reflection.resize(w * ratio, pxHeight);
      camera.aspect = w / h;
      u.uAspect.value = camera.aspect;
      const mast = host.querySelector<HTMLElement>('.mast');
      if (mast === null) throw new Error('航线没有标题区');
      land.resize(Math.max(58, mast.getBoundingClientRect().bottom + 4) / h);
    },
    project(position: Vector3) {
      return scratch.copy(position).project(camera);
    },
    posterBounds() {
      const rect = canvas.getBoundingClientRect();
      const { width, height } = land.size;
      const p = scratch.set(width * 0.5, 32, -230 - height * 0.5).project(camera);
      return new DOMRect(
        rect.x + rect.width * (1 - p.x) * 0.5,
        rect.y + rect.height * (1 - p.y) * 0.5,
        rect.width * p.x,
        rect.height * p.y,
      );
    },
    render(t: number, time: number, dt: number, x: number, y: number, reduced: boolean) {
      u.uStory.value = t;
      u.uTime.value = time;
      shoot(camera, t, x, y, viewportHeight);
      u.uPixels.value = pxHeight * camera.projectionMatrix.elements[5] * 0.5;
      sky(t);
      boat(t, time);
      land.frame(t);
      harbor.at(t)?.frame(t);
      port.at(t)?.(t);
      stars.frame(t, time);
      personal?.paint(t, time, dt, reduced);
      const lake = personal === null || personal.tree === null ? null : personal.tree.level();
      reflection.paint(t, lake);
      renderer.render(scene, camera);
      cutouts.paint(t, time, camera.aspect, x, y, reduced);
    },
  };
  // 从 WebView 返回时释放当前旅程持有的 GPU 资源，浏览器的前进后退缓存仍然保留。
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) {
      prep.stop();
      land.dispose();
      personal?.dispose();
      cutouts.dispose();
      reflection.target.dispose();
      renderer.dispose();
    }
  });
  return display;
}

export type World = ReturnType<typeof createWorld>;
