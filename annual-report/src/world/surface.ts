import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { color, type XYZ } from './parts.ts';
import { TAU } from './path.ts';

type SurfacePoint = (u: number, v: number) => XYZ;
type Section = (t: number) => [number, number];

/** 相邻面片共享顶点。只有转角、材料边界与纹理接缝才拆开，曲面法线在接缝处仍然连续。 */
export class Surface {
  private readonly positions: number[] = [];
  private readonly pigments: number[] = [];
  private readonly finish: number[] = [];
  private readonly coords: number[] = [];
  private readonly indices: number[] = [];
  private readonly seams: number[] = [];

  patch(columns: number, rows: number, at: SurfacePoint, hex: number, material: number, wrap = false) {
    const ink = color(hex);
    const stride = columns + 1;
    for (let y = 0; y <= rows; y++) {
      const start = this.finish.length;
      if (wrap) this.seams.push(start, start + columns);
      for (let x = 0; x <= columns; x++) {
        const s = x / columns,
          t = y / rows;
        this.positions.push(...at(s, t));
        this.pigments.push(...ink);
        this.finish.push(material);
        this.coords.push(s, t);
        if (x < columns && y < rows) {
          const a = start + x,
            b = a + stride;
          this.indices.push(a, a + 1, b, b, a + 1, b + 1);
        }
      }
    }
  }

  turn(x: number, z: number, segments: number, steps: number, section: Section, hex: number, material: number) {
    let r = 0,
      y = 0;
    this.patch(
      segments,
      steps,
      (s, t) => {
        if (s === 0) [r, y] = section(t);
        return [x + r * Math.cos(s * TAU), y, z - r * Math.sin(s * TAU)];
      },
      hex,
      material,
      true,
    );
  }

  /** 沿曲线平移截面的基底。法线不会因为枝条或缆绳经过竖直方向而突然翻面。 */
  tube(
    steps: number,
    sides: number,
    path: (t: number) => XYZ,
    radius: (t: number) => number,
    hex: number,
    material: number,
  ) {
    const axis = new Vector3(),
      across = new Vector3(),
      up = new Vector3();
    const centre = new Vector3();
    let r = 0;
    this.patch(
      sides,
      steps,
      (s, t) => {
        if (s === 0) {
          centre.fromArray(path(t));
          r = radius(t);
          const a = path(Math.max(0, t - 0.25 / steps)),
            b = path(Math.min(1, t + 0.25 / steps));
          axis.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
          if (t === 0) {
            if (Math.abs(axis.z) < 0.9) across.set(0, 0, 1);
            else across.set(1, 0, 0);
          }
          up.crossVectors(axis, across).normalize();
          across.crossVectors(up, axis).normalize();
        }
        const x = r * Math.cos(s * TAU),
          y = r * Math.sin(s * TAU);
        return [
          centre.x + x * across.x + y * up.x,
          centre.y + x * across.y + y * up.y,
          centre.z + x * across.z + y * up.z,
        ];
      },
      hex,
      material,
      true,
    );
  }

  geometry() {
    const g = new BufferGeometry();
    g.setIndex(this.indices);
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    g.setAttribute('tint', new Float32BufferAttribute(this.pigments, 3));
    g.setAttribute('finish', new Float32BufferAttribute(this.finish, 1));
    g.setAttribute('uv', new Float32BufferAttribute(this.coords, 2));
    g.computeVertexNormals();
    const n = g.getAttribute('normal');
    const sum = new Vector3();
    for (let i = 0; i < this.seams.length; i += 2) {
      const a = this.seams[i],
        b = this.seams[i + 1];
      sum.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, sum.x, sum.y, sum.z);
      n.setXYZ(b, sum.x, sum.y, sum.z);
    }
    return g;
  }
}
