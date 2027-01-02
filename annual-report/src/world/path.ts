import { MathUtils, PerspectiveCamera, Vector3 } from 'three';

export const END = 18;
export const { clamp, lerp, smoothstep } = MathUtils;
export const phase = (t: number, a: number, b: number) => smoothstep(t, a, b);
export const band = (t: number, a: number, b: number, c: number, d: number) => phase(t, a, b) * (1 - phase(t, c, d));
export const TAU = Math.PI * 2;

// 纵深参数 d 对应世界的 -Z。纸张、河床、城市、星系与回程的坐标都基于同一根轴。
export const river = (d: number) => 1.05 * Math.sin((d + 7) * 0.148) + 0.34 * Math.sin(d * 0.29);
export const skyHeight = 34;
export const orbit = new Vector3(0, 33, -87);
export const basin = 191;
export const chartDepth = 230;
// 回程的纸船、年轮和水印共用锚点，从河道一起贴回纸面。
export const returnZ = (t: number) => -233.7 + 4.53 * phase(t, 17, 17.65);
export const returnY = (t: number) => 31.3 + 0.51 * phase(t, 16.36, 17);

// 时刻、横移、高度、纵深、俯仰角、偏航角、倾角、焦距系数。
// 全程一台相机，跨过纸面、码头、星核、信封、沙漏的期间没有重置视角。
type Shot = [number, number, number, number, number, number, number, number];
const keys: Shot[] = [
  [0, 0, 10, -11, -90, 0, 0, 1],
  [0.25, 0.08, 8.7, -12.1, -69, 0, -3, 0.96],
  [0.52, -0.33, 5.2, -12, -29, -1, -5, 1.04],
  [0.8, -0.23, 2.55, -7, -9, -5, -1, 1.06],
  [1, 0.22, 2.06, -3, -7, -5, 0, 1],
  [1.5, 1.24, 2.75, 5, -11, 5.5, 4, 0.96],
  [2, -0.34, 2.04, 13, -6, 6, 1, 0.97],
  [2.54, -1.31, 3.95, 21, -14, -6, -4, 1.04],
  [3, -0.49, 5.2, 29, -18, -7, -1, 1.01],
  [3.6, 1.04, 5.6, 38, -16, 5, 3, 0.94],
  [4, 0.69, 6.95, 44, -7, 5, 0, 1],
  [4.44, -1.1, 11, 53, 15, -4, -6, 1.05],
  [5, 0, 19.7, 64, 31, 0, 0, 1],
  [5.57, 1.16, 27.85, 77.1, 24, 6, 10, 1.1],
  [6, 0.04, 32.1, 84.3, 14, 0.6, 0, 1.04],
  [6.62, 0, skyHeight, 92.7, 0, 0, -4, 0.97],
  [7, 0, skyHeight, 97, 0, 0, 0, 1],
  [7.6, -0.6, 34.15, 102, -3, -4, 2, 0.98],
  [8, 0, 34, 106, -4, 0, 0, 0.97],
  [8.6, 0.68, 32.8, 115, -6, 5, 5, 1.1],
  [9, -0.39, 32.14, 121, -5, -6, 0, 0.94],
  [9.55, -1.07, 31.8, 129, 1, -9, -7, 1],
  [10, 0, 32.55, 136, -1, 0, 0, 1],
  [10.5, 1.6, 35.2, 143.4, -17, 7, 5, 0.95],
  [11, 0.3, 36, 151, -17, 2, 0, 1.06],
  [11.5, -0.42, 34, 158, -4, -3, -4, 1],
  [12, 0, 33.75, 164, -1, 0, 0, 0.98],
  [12.6, 0, 33.7, 173, 0, 0, 12, 1.08],
  [13, 0.15, 33.8, 179, -2, 2, 2, 0.94],
  [13.55, -0.94, 32.9, 187, 5, -6, -5, 1.02],
  [14, 0, 33.1, basin, 2, 0, 0, 1],
  [14.48, 1, 34, 197, -4, 5, 5, 1],
  [15, 0, 33.7, 203, -6, 0, 0, 0.99],
  [15.42, 0, 32.9, 211, -6, 0, -8, 1.03],
  [16, 0, 33.55, 218, -2, 0, 0, 1],
  [16.42, -0.3, 35.75, 220, -16, -2, 4, 1.02],
  [17, 0.45, 39.8, 224, -42, 4, 0, 1],
  [17.55, 0.12, 40.4, 229, -79, 2, -3, 0.95],
  [18, 0, 42, chartDepth, -90, 0, 0, 1],
];

function spline(i: number, col: number, t: number): number {
  const b = keys[i];
  const c = keys[i + 1];
  const a = keys[Math.max(0, i - 1)];
  const d = keys[Math.min(i + 2, keys.length - 1)];
  const span = c[0] - b[0];
  const s = clamp((t - b[0]) / span, 0, 1);
  // 限制拐点切线，急转的轨道不会在停留处穿过地面或多退半步。
  const tangent = (p: Shot, q: Shot, r: Shot) => {
    const v = (q[col] - p[col]) / (q[0] - p[0]);
    const w = (r[col] - q[col]) / (r[0] - q[0]);
    return v * w > 0 ? ((2 * v * w) / (v + w)) * span : 0;
  };
  return lerp(b[col], c[col], s * s * (3 - 2 * s)) + s * (1 - s) * ((1 - s) * tangent(a, b, c) - s * tangent(b, c, d));
}

export function shoot(camera: PerspectiveCamera, t: number, pointerX: number, pointerY: number, viewportHeight: number) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const at = (col: number) => spline(i, col, t);
  const freedom = phase(t, 0.18, 0.86) * (1 - phase(t, 16, 17.8)) * (1 - band(t, 5.95, 6.35, 7.85, 8.42));
  const treeStill = 1 - band(t, 15.51, 15.92, 16.15, 16.58);
  const pan = pointerX * freedom * treeStill;
  const tilt = pointerY * freedom * treeStill;
  const fov = clamp(0.236 / camera.aspect, 0.5, 0.685);
  const wide = phase(camera.aspect, 0.86, 1.72);
  const closer = Math.max(
    band(t, 4.31, 4.95, 5.19, 5.95),
    band(t, 7.32, 7.92, 8.05, 8.57),
    band(t, 9.49, 9.99, 10.08, 10.48),
    band(t, 11.48, 11.93, 12.15, 12.51),
    band(t, 12.62, 12.96, 13.16, 13.59),
  );
  camera.fov = MathUtils.radToDeg(2 * Math.atan(fov * at(7) * (1 - wide * closer * 0.188)));
  camera.position.set(at(1) + pan * 0.24, at(2) - tilt * 0.16, -at(3));
  camera.rotation.set(
    MathUtils.degToRad(at(4) + tilt),
    MathUtils.degToRad(at(5) + pan * 1.5),
    MathUtils.degToRad(at(6)),
    'YXZ',
  );
  camera.updateProjectionMatrix();
  // 宽屏把主角移出左侧的题字区域，触点反投影仍使用真实的逆矩阵。
  const framing =
    wide *
    Math.max(
      band(t, 4.45, 4.92, 5.4, 6),
      band(t, 7.53, 8, 8.16, 8.7),
      band(t, 9.3, 9.96, 10.08, 10.65),
      band(t, 11.47, 11.94, 12.16, 12.65),
      band(t, 12.59, 12.94, 16.23, 16.81),
    );
  camera.projectionMatrix.elements[8] = -0.155 * framing;
  // 短竖屏要给靠上的旁白和查看详情入口留出空间，镜头和点选共用调整后的投影。
  const tight = (1 - phase(viewportHeight, 580, 826)) * (1 - phase(camera.aspect, 0.74, 1.12));
  const drop = Math.max(
    0.19 * band(t, 9.43, 9.9, 10.16, 10.56),
    0.132 * band(t, 11.49, 11.86, 12.07, 12.33),
    0.151 * band(t, 13.47, 13.95, 14.14, 14.54),
    0.133 * band(t, 14.5, 14.92, 15.11, 15.39),
  );
  camera.projectionMatrix.elements[9] = drop * tight;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  camera.updateMatrixWorld();
}

/** 首尾的纸张以视口短边定宽，竖屏和宽屏都能在纸周围留出空气。 */
export function sheetSpan(camera: PerspectiveCamera, margin: number) {
  const half = clamp(0.236 / camera.aspect, 0.5, 0.685);
  const height = half * 20 * clamp(1 - 2 * margin, 0.46, 0.812);
  const width = Math.min(height * 0.76, half * 20 * camera.aspect * 0.878);
  return { width, height };
}
