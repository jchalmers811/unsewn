// The cutting marker: every pattern piece nested on one length of cloth with as little waste as possible, the way a
// cutter lays out a marker. Pure maths, no three.js, so it runs in tests.
//
// The grain runs down the length of the cloth (parallel to the selvedges), so a piece may only be turned 180°, never
// sideways. Pieces go in left to right; each is slid as far left as it will go against the pieces already down, trying
// it both ways up and at every height, and the placement that leaves the least empty cloth behind it wins. Tapered
// gores end up head to toe, interlocking.

import type { Panel } from './pattern.ts';

export type Point = [number, number];

export interface Placement {
  /** Centre of the piece's flat bounding box, in marker coordinates (origin at the centre of the cloth, y up). */
  x: number;
  y: number;
  /** Turned 180° (head to toe). */
  turned: boolean;
}

export interface Marker {
  /** Selvedge to selvedge (x) and the length of cloth used (y), in metres. */
  width: number;
  length: number;
  placements: Placement[];
  /** Each piece's outline in marker coordinates, in order around the piece. */
  outlines: Point[][];
  /** Area of the pieces, and the share of the cloth they use (0 to 1). */
  pieceArea: number;
  utilisation: number;
}

export interface MarkerOptions {
  /** Narrowest gap between two pieces, for the cut: metres. */
  gap?: number;
  /** Height of one band of the profile: metres. Smaller is tighter and slower. */
  band?: number;
  /** Clear cloth left at each selvedge and each cut end: metres. */
  margin?: number;
  /** Selvedge to selvedge: metres. Defaults to the narrowest cloth the pieces fit, to the centimetre. */
  width?: number;
}

/** A piece's outline, in its own flat coordinates: down the left edge, along the hem, up the right edge, across the top. */
export function panelOutline(p: Panel): Point[] {
  const at = (j: number, i: number): Point => [p.flat[(j * p.cols + i) * 2], p.flat[(j * p.cols + i) * 2 + 1]];
  const out: Point[] = [];
  for (let j = 0; j < p.rows; j++) out.push(at(j, 0));
  for (let i = 1; i < p.cols; i++) out.push(at(p.rows - 1, i));
  for (let j = p.rows - 2; j >= 0; j--) out.push(at(j, p.cols - 1));
  for (let i = p.cols - 2; i > 0; i--) out.push(at(0, i));
  return out;
}

/** Area of a simple polygon (shoelace). */
export function polygonArea(poly: Point[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i];
    const [x1, y1] = poly[(i + 1) % poly.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}

/** Leftmost and rightmost x of a polygon within the band y0 ≤ y ≤ y1, or null if it doesn't reach the band. */
function bandExtent(poly: Point[], y0: number, y1: number): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  const take = (x: number) => {
    min = Math.min(min, x);
    max = Math.max(max, x);
  };
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    // Clip the edge to the band and take its ends.
    const lo = Math.max(Math.min(ay, by), y0);
    const hi = Math.min(Math.max(ay, by), y1);
    if (lo > hi) continue;
    if (ay === by) {
      take(ax);
      take(bx);
      continue;
    }
    const xAt = (y: number) => ax + ((y - ay) / (by - ay)) * (bx - ax);
    take(xAt(lo));
    take(xAt(hi));
  }
  return min <= max ? [min, max] : null;
}

/**
 * Nest the pieces on one length of cloth (selvedge to selvedge is x, the length is y). Returns where each piece goes
 * and how much of the cloth it uses. Throws if the pieces don't fit across `options.width`.
 */
export function nestPieces(panels: Panel[], options: MarkerOptions = {}): Marker {
  const { gap = 0.006, band = 0.004, margin = 0.015 } = options;

  // Pieces in their own frame, centred on their bounding box, both ways up.
  const shapes = panels.map((p) => {
    const cx = (p.bounds.minX + p.bounds.maxX) / 2;
    const cy = (p.bounds.minY + p.bounds.maxY) / 2;
    const upright = panelOutline(p).map(([x, y]): Point => [x - cx, y - cy]);
    const turned = upright.map(([x, y]): Point => [-x, -y]);
    return { upright, turned, half: (p.bounds.maxY - p.bounds.minY) / 2 };
  });
  const tallest = Math.max(...shapes.map((s) => s.half * 2));
  const bands = Math.ceil(tallest / band);
  const height = bands * band;

  // The rightmost cloth used so far, band by band (band 0 at the top). Starts at the left margin.
  const edge = new Float64Array(bands).fill(-gap);

  // Bigger pieces first, so small ones (straps) fill the gaps they leave; placements keep the original order.
  const order = panels.map((_, i) => i).sort((a, b) => polygonArea(shapes[b].upright) - polygonArea(shapes[a].upright));
  const placed: Placement[] = new Array(panels.length);

  for (const pi of order) {
    const s = shapes[pi];
    let best: { score: number; x: number; turned: boolean; reach: number[]; from: number } | null = null;
    for (const turned of [false, true]) {
      const poly = turned ? s.turned : s.upright;
      const span = Math.ceil((s.half * 2) / band);
      // The piece's extent in each band it covers, top band first (y from +half down).
      const reach: [number, number][] = [];
      for (let b = 0; b < span; b++) {
        const y1 = s.half - b * band;
        const y0 = Math.max(y1 - band, -s.half);
        reach.push(bandExtent(poly, y0, y1) ?? [Infinity, -Infinity]);
      }
      for (let from = 0; from + span <= bands; from++) {
        let x = -Infinity;
        for (let b = 0; b < span; b++) if (reach[b][0] !== Infinity) x = Math.max(x, edge[from + b] + gap - reach[b][0]);
        // Empty cloth this placement leaves between the piece and what's already down, plus how far right it reaches.
        let waste = 0;
        let right = -Infinity;
        for (let b = 0; b < span; b++) {
          if (reach[b][0] === Infinity) continue;
          waste += x + reach[b][0] - edge[from + b];
          right = Math.max(right, x + reach[b][1]);
        }
        const score = waste * band + right * 0.02;
        if (!best || score < best.score - 1e-9) {
          best = { score, x, turned, reach: reach.map((r) => r[1]), from };
        }
      }
    }
    if (!best) throw new Error(`Piece ${panels[pi].name} is taller than the marker`);
    best.reach.forEach((r, b) => {
      if (r !== -Infinity) edge[best.from + b] = Math.max(edge[best.from + b], best.x + r);
    });
    // For now x runs from the left margin and y down from the top of the first band.
    placed[pi] = { x: best.x, y: -(best.from * band + s.half), turned: best.turned };
  }

  const used = Math.max(...edge);
  const width = options.width ?? Math.ceil((used + 2 * margin) * 100 - 1e-6) / 100;
  const usable = width - 2 * margin;
  if (used > usable + 1e-9) {
    throw new Error(`The pieces need ${(used + 2 * margin).toFixed(3)} m of width; the cloth is ${width} m`);
  }
  // Centre on the cloth: x from the left selvedge, then shift so the cloth's centre is the origin.
  const length = height + 2 * margin;
  const dx = -width / 2 + margin + (usable - used) / 2;
  const dy = height / 2;
  const placements = placed.map((p) => ({ x: p.x + dx, y: p.y + dy, turned: p.turned }));
  const outlines = markerOutlines(panels, placements);
  const pieceArea = outlines.reduce((a, o) => a + polygonArea(o), 0);
  return { width, length, placements, outlines, pieceArea, utilisation: pieceArea / (width * length) };
}

/** Each piece's outline where the marker puts it. */
export function markerOutlines(panels: Panel[], placements: Placement[]): Point[][] {
  return panels.map((p, i) => {
    const { x, y, turned } = placements[i];
    const cx = (p.bounds.minX + p.bounds.maxX) / 2;
    const cy = (p.bounds.minY + p.bounds.maxY) / 2;
    const s = turned ? -1 : 1;
    return panelOutline(p).map(([px, py]): Point => [x + s * (px - cx), y + s * (py - cy)]);
  });
}
