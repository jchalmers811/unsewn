// Turns flattened panels into the vertex data the unsew shader needs. Pure arrays, no three.js.

import type { Placement } from './marker.ts';
import { type Panel, layoutPanels, panelIndices } from './pattern.ts';

export interface GarmentArrays {
  vertexCount: number;
  /** Sewn position (vec3). */
  position: Float32Array;
  /** Sewn normal (vec3). */
  normal: Float32Array;
  /** Fabric coordinates in metres (vec2): the flat piece's x and y, so the grain is the same on every piece. */
  uv: Float32Array;
  /** Distance to the nearest stitched edge in metres (float). */
  seam: Float32Array;
  /** The panel's sewn centroid (vec3). */
  centre: Float32Array;
  /** The panel's mean outward normal (vec3): where it moves when the seams open. */
  out: Float32Array;
  /** Axis (xyz) and angle (w) that turn the panel's outward normal to face the viewer (+z) (vec4). */
  turn: Float32Array;
  /** The panel's place in the unsew sequence, 0 to 1 (float). */
  order: Float32Array;
  index: Uint32Array;
}

export interface FlatArrays {
  /** Position in the pattern layout (vec3, z = 0). */
  flat: Float32Array;
  /** Centre of the piece in the layout (vec3). */
  flatCentre: Float32Array;
  width: number;
  height: number;
}

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function buildGarment(panels: Panel[]): GarmentArrays {
  const vertexCount = panels.reduce((n, p) => n + p.rows * p.cols, 0);
  const position = new Float32Array(vertexCount * 3);
  const normal = new Float32Array(vertexCount * 3);
  const uv = new Float32Array(vertexCount * 2);
  const seam = new Float32Array(vertexCount);
  const centre = new Float32Array(vertexCount * 3);
  const out = new Float32Array(vertexCount * 3);
  const turn = new Float32Array(vertexCount * 4);
  const order = new Float32Array(vertexCount);
  const index: number[] = [];

  let base = 0;
  panels.forEach((p, pi) => {
    const n = p.rows * p.cols;
    const idx = panelIndices(p.rows, p.cols, base);
    index.push(...idx);
    position.set(p.sewn, base * 3);
    seam.set(p.seam, base);
    for (let k = 0; k < n; k++) uv.set([p.flat[k * 2], p.flat[k * 2 + 1]], (base + k) * 2);

    // Area-weighted vertex normals and the panel's mean normal.
    const at = (k: number): V3 => [position[k * 3], position[k * 3 + 1], position[k * 3 + 2]];
    let mean: V3 = [0, 0, 0];
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
      const f = cross(sub(at(b), at(a)), sub(at(c), at(a)));
      for (const v of [a, b, c]) for (let d = 0; d < 3; d++) normal[v * 3 + d] += f[d];
      mean = [mean[0] + f[0], mean[1] + f[1], mean[2] + f[2]];
    }
    mean = norm(mean);

    let c: V3 = [0, 0, 0];
    for (let k = 0; k < n; k++) c = [c[0] + p.sewn[k * 3] / n, c[1] + p.sewn[k * 3 + 1] / n, c[2] + p.sewn[k * 3 + 2] / n];

    // Shortest rotation from the mean normal to +z.
    const axisRaw = cross(mean, [0, 0, 1]);
    const s = Math.hypot(...axisRaw);
    const cosA = mean[2];
    const axis: V3 = s < 1e-6 ? [0, 1, 0] : norm(axisRaw);
    const angle = s < 1e-6 ? (cosA > 0 ? 0 : Math.PI) : Math.atan2(s, cosA);

    for (let k = 0; k < n; k++) {
      const v = base + k;
      const nv = norm([normal[v * 3], normal[v * 3 + 1], normal[v * 3 + 2]]);
      normal.set(nv, v * 3);
      centre.set(c, v * 3);
      out.set(mean, v * 3);
      turn.set([...axis, angle], v * 4);
      order[v] = panels.length > 1 ? pi / (panels.length - 1) : 0;
    }
    base += n;
  });

  return { vertexCount, position, normal, uv, seam, centre, out, turn, order, index: Uint32Array.from(index) };
}

/** Where every vertex goes when the garment is laid flat, `perRow` pieces per row, centred on (0, centreY). */
export function buildFlat(panels: Panel[], perRow: number, centreY: number): FlatArrays {
  const { offsets, width, height } = layoutPanels(panels, perRow, { centreY });
  const vertexCount = panels.reduce((n, p) => n + p.rows * p.cols, 0);
  const flat = new Float32Array(vertexCount * 3);
  const flatCentre = new Float32Array(vertexCount * 3);
  let base = 0;
  panels.forEach((p, pi) => {
    const [ox, oy] = offsets[pi];
    const cx = ox + (p.bounds.minX + p.bounds.maxX) / 2;
    const cy = oy + (p.bounds.minY + p.bounds.maxY) / 2;
    for (let k = 0; k < p.rows * p.cols; k++) {
      flat.set([ox + p.flat[k * 2], oy + p.flat[k * 2 + 1], 0], (base + k) * 3);
      flatCentre.set([cx, cy, 0], (base + k) * 3);
    }
    base += p.rows * p.cols;
  });
  return { flat, flatCentre, width, height };
}

/**
 * Where every vertex's piece sits on the cutting marker (vec4 per vertex): the centre of its bounding box on the cloth
 * (x, y, with the cloth centred on (0, centreY)), 1 if it's turned head to toe, and the order the pieces lift off the
 * cloth (0 to 1, left to right).
 */
export function buildMarker(panels: Panel[], placements: Placement[], centreY: number): Float32Array {
  const vertexCount = panels.reduce((n, p) => n + p.rows * p.cols, 0);
  const out = new Float32Array(vertexCount * 4);
  const byX = placements.map((p, i) => [p.x, i] as const).sort((a, b) => a[0] - b[0]);
  const rank = new Array<number>(panels.length);
  byX.forEach(([, i], r) => (rank[i] = panels.length > 1 ? r / (panels.length - 1) : 0));
  let base = 0;
  panels.forEach((p, pi) => {
    const { x, y, turned } = placements[pi];
    for (let k = 0; k < p.rows * p.cols; k++) out.set([x, centreY + y, turned ? 1 : 0, rank[pi]], (base + k) * 4);
    base += p.rows * p.cols;
  });
  return out;
}
