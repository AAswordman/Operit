import { Matrix4, WebGLRenderTarget, type WebGLRenderer, type PerspectiveCamera, type Scene, type Object3D } from 'three';
import type { Uniforms } from './parts.ts';

import { clamp } from './path.ts';

const waterLayer = 1;

/** 只让水线上方的实物进入倒影，纸张、天空和水面不会递归采样自己。 */
export function reflectInWater(item: Object3D) {
  item.traverse((child) => child.layers.enable(waterLayer));
}

/** 同一部相机在水面下的镜像。投影和主镜头完全一致，折返滚动到河城也无需重建纹理。 */
export function riverReflection(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, u: Uniforms) {
  const target = new WebGLRenderTarget(1, 1);
  target.scissorTest = true;
  const flip = new Matrix4().makeScale(1, -1, 1);
  const world = new Matrix4();
  return {
    target,
    resize(w: number, h: number) {
      const ratio = Math.min(0.65, Math.sqrt(215_000 / (w * h)));
      target.setSize(Math.round(w * ratio), Math.round(h * ratio));
    },
    paint(t: number, lake: number | null) {
      const city = t > 0.61 && t < 4.43;
      if (!city && (lake === null || t <= 15.46 || t >= 16.92)) return;
      flip.elements[13] = lake === null ? 0 : 2 * lake;
      const mask = camera.layers.mask;
      const alpha = renderer.getClearAlpha();
      const pixels = u.uPixels.value;
      const update = camera.matrixWorldAutoUpdate;
      world.copy(camera.matrixWorld);
      // 根据两侧视线与水面的交点裁掉地平线上方的镜像区域，留出最大扰动和滤波边距。
      const view = world.elements,
        projection = camera.projectionMatrix.elements;
      const horizon = ((view[9] + Math.abs(view[1] / projection[0])) * projection[5]) / view[5];
      const height = !city || t < 0.8 ? 1 : clamp(0.55 + 0.5 * horizon, 0, 1);
      target.scissor.set(0, 0, target.width, Math.ceil(target.height * height));
      camera.matrixWorldAutoUpdate = false;
      camera.layers.set(waterLayer);
      camera.matrixWorld.premultiply(flip);
      camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
      u.uPixels.value = target.height * camera.projectionMatrix.elements[5] * 0.5;
      try {
        renderer.setClearAlpha(0);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(null);
        renderer.setClearAlpha(alpha);
        camera.matrixWorld.copy(world);
        camera.matrixWorldInverse.copy(world).invert();
        camera.matrixWorldAutoUpdate = update;
        camera.layers.mask = mask;
        u.uPixels.value = pixels;
      }
    },
  };
}
