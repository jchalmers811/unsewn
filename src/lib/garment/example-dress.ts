// The example garment: a sleeveless princess-seam A-line dress, 8 panels and 2 straps, generated in code.
// It stands in for Kate's CLO dress (plan.md M4). Heights in metres on a ~1.7 m figure, +z is the front.

import type { PanelSource, Vec3 } from './pattern.ts';

interface Ring {
  y: number;
  /** Half-width (x) and half-depth (z) of the body section. */
  rx: number;
  rz: number;
  /** Forward shift of the section (bust sits forward of the back). */
  cz: number;
  /** Flare folds: depth as a fraction of the radius. */
  fold: number;
}

const RINGS: Ring[] = [
  { y: 1.37, rx: 0.134, rz: 0.094, cz: 0.004, fold: 0 },
  { y: 1.27, rx: 0.156, rz: 0.116, cz: 0.012, fold: 0 },
  { y: 1.17, rx: 0.136, rz: 0.1, cz: 0.006, fold: 0 },
  { y: 1.05, rx: 0.124, rz: 0.091, cz: 0, fold: 0 },
  { y: 0.91, rx: 0.158, rz: 0.118, cz: -0.004, fold: 0.004 },
  { y: 0.78, rx: 0.19, rz: 0.146, cz: -0.004, fold: 0.012 },
  { y: 0.58, rx: 0.242, rz: 0.2, cz: 0, fold: 0.032 },
  { y: 0.4, rx: 0.3, rz: 0.262, cz: 0, fold: 0.058 },
];

const FOLDS = 16;
const ROWS_PER_SPAN = 10;
const PANEL_COLS = 13;

const gauss = (y: number, mid: number, width: number) => Math.exp(-(((y - mid) / width) ** 2));

/** Body section at every row, Catmull-Rom through the rings so the silhouette has no kinks. */
function rows(): Ring[] {
  const at = (i: number) => RINGS[Math.min(Math.max(i, 0), RINGS.length - 1)];
  const cr = (p0: number, p1: number, p2: number, p3: number, u: number) =>
    0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3);
  const out: Ring[] = [];
  for (let i = 0; i < RINGS.length - 1; i++) {
    const [r0, r1, r2, r3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < ROWS_PER_SPAN; s++) {
      const u = s / ROWS_PER_SPAN;
      const c = (k: keyof Ring) => cr(r0[k], r1[k], r2[k], r3[k], u);
      out.push({ y: r1.y + (r2.y - r1.y) * u, rx: c('rx'), rz: c('rz'), cz: c('cz'), fold: Math.max(0, c('fold')) });
    }
  }
  out.push(RINGS[RINGS.length - 1]);
  return out;
}

function point(r: Ring, theta: number): Vec3 {
  const w = 1 + r.fold * Math.sin(theta * FOLDS + 0.6);
  return [Math.cos(theta) * r.rx * w, r.y, r.cz + Math.sin(theta) * r.rz * w];
}

/**
 * Seam m sits between panel m and panel m+1 (panel k is centred at 90° + k·45°).
 * The four princess seams curve: away from the centre panels over the bust and shoulder blades, in at the waist.
 */
function seamAngle(m: number, y: number): number {
  const base = Math.PI / 2 + Math.PI / 8 + (m * Math.PI) / 4;
  const front = 0.17 * gauss(y, 1.27, 0.07) - 0.07 * gauss(y, 1.05, 0.09);
  const back = 0.08 * gauss(y, 1.25, 0.08) - 0.06 * gauss(y, 1.05, 0.09);
  switch (((m % 8) + 8) % 8) {
    case 0: return base + front; // centre front | side front right
    case 7: return base - front; // side front left | centre front
    case 3: return base - back; // side back right | centre back
    case 4: return base + back; // centre back | side back left
    default: return base;
  }
}

const PANEL_NAMES = [
  'Centre front',
  'Side front right',
  'Side right',
  'Side back right',
  'Centre back',
  'Side back left',
  'Side left',
  'Side front left',
];

/** Gore k: between seam k-1 (lower angle, its right edge from outside) and seam k (higher angle, its left edge). */
function gore(k: number, body: Ring[]): PanelSource {
  const grid = body.map((r) => {
    const upper = seamAngle(k, r.y);
    const lower = seamAngle(k - 1, r.y);
    const row: Vec3[] = [];
    for (let i = 0; i < PANEL_COLS; i++) row.push(point(r, upper - (i / (PANEL_COLS - 1)) * (upper - lower)));
    return row;
  });
  return { name: PANEL_NAMES[k], grid, stitched: { left: true, right: true, bottom: true } };
}

/** A strap over the shoulder, front end first; from above, left to right is −x. */
function strap(side: 'left' | 'right'): PanelSource {
  const s = side === 'left' ? 1 : -1;
  const path: Vec3[] = [
    [0.084 * s, 1.364, 0.074],
    [0.094 * s, 1.47, 0.045],
    [0.096 * s, 1.5, -0.005],
    [0.092 * s, 1.46, -0.055],
    [0.086 * s, 1.364, -0.07],
  ];
  const steps = 24;
  const width = 0.028;
  const cols = 3;
  const grid: Vec3[][] = [];
  for (let n = 0; n <= steps; n++) {
    const t = (n / steps) * (path.length - 1);
    const i = Math.min(Math.floor(t), path.length - 2);
    const u = t - i;
    const p0 = path[Math.max(i - 1, 0)];
    const p1 = path[i];
    const p2 = path[i + 1];
    const p3 = path[Math.min(i + 2, path.length - 1)];
    const c = (k: 0 | 1 | 2) =>
      0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u ** 3);
    const row: Vec3[] = [];
    for (let col = 0; col < cols; col++) row.push([c(0) + width / 2 - (col * width) / (cols - 1), c(1), c(2)]);
    grid.push(row);
  }
  return { name: `Strap ${side}`, grid, stitched: { left: true, right: true, bottom: false } };
}

/**
 * The dress's pieces in pattern order: around the body from centre back, so each piece's right edge sews to the
 * next piece's left edge, then the straps.
 */
export function exampleDress(): PanelSource[] {
  const body = rows();
  const order = [4, 3, 2, 1, 0, 7, 6, 5];
  return [...order.map((k) => gore(k, body)), strap('left'), strap('right')];
}

/** Pairs of [piece, piece] (indices into exampleDress()) where the first's right edge sews to the second's left. */
export const EXAMPLE_SEAMS: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 0],
];
