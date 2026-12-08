// Pattern panels: a garment is a set of panels, each a grid of 3D points as sewn. Each panel is flattened back
// into its 2D pattern piece, so the garment can be "unsewn". Pure maths, no three.js, so it runs in tests.

export type Vec3 = [number, number, number];

/** A panel as sewn: rows run top to bottom, columns run left to right as seen from outside the garment. */
export interface PanelSource {
  name: string;
  grid: Vec3[][];
  /** Which edges are seams or hems (topstitched): left/right are the first/last column, bottom is the last row. */
  stitched: { left: boolean; right: boolean; bottom: boolean };
}

export interface Panel {
  name: string;
  rows: number;
  cols: number;
  /** Sewn 3D positions, row-major (rows × cols × 3). */
  sewn: Float32Array;
  /** Flat pattern positions (rows × cols × 2), in metres; top edge at y = 0, centre line at x = 0, y runs down negative. */
  flat: Float32Array;
  /** Distance to the nearest stitched edge, in metres (rows × cols). */
  seam: Float32Array;
  /** Bounding box of the flat piece. */
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Unroll a panel. Each row keeps its arc length (so hems keep their flare), and rows are spaced by the length of the
 * panel's centre line. Exact for panels that are developable (cones, cylinders, gores of them); close enough for
 * gently doubly-curved ones.
 */
export function flattenPanel(src: PanelSource): Panel {
  const rows = src.grid.length;
  const cols = src.grid[0].length;
  const centre = Math.floor(cols / 2);
  const sewn = new Float32Array(rows * cols * 3);
  const flat = new Float32Array(rows * cols * 2);
  const seam = new Float32Array(rows * cols);

  let down = 0;
  const rowLength: number[] = [];
  const rowY: number[] = [];
  const arcs: number[][] = [];
  for (let j = 0; j < rows; j++) {
    const row = src.grid[j];
    if (row.length !== cols) throw new Error(`${src.name}: row ${j} has ${row.length} points, expected ${cols}`);
    if (j > 0) down += dist(src.grid[j - 1][centre], row[centre]);
    rowY.push(-down);
    const arc = [0];
    for (let i = 1; i < cols; i++) arc.push(arc[i - 1] + dist(row[i - 1], row[i]));
    arcs.push(arc);
    rowLength.push(arc[cols - 1]);
  }
  const totalDown = down;

  let minX = Infinity;
  let maxX = -Infinity;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      const p = src.grid[j][i];
      sewn.set(p, k * 3);
      const x = arcs[j][i] - arcs[j][centre];
      const y = rowY[j];
      flat[k * 2] = x;
      flat[k * 2 + 1] = y;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      const edges = [
        src.stitched.left ? arcs[j][i] : Infinity,
        src.stitched.right ? rowLength[j] - arcs[j][i] : Infinity,
        src.stitched.bottom ? totalDown + y : Infinity,
      ];
      seam[k] = Math.min(...edges, 1);
    }
  }

  return { name: src.name, rows, cols, sewn, flat, seam, bounds: { minX, maxX, minY: -totalDown, maxY: 0 } };
}

/** Triangle indices for a panel grid, counter-clockwise as seen from outside (and from +z when laid flat). */
export function panelIndices(rows: number, cols: number, offset = 0): number[] {
  const out: number[] = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = offset + j * cols + i;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      out.push(a, c, b, b, c, d);
    }
  }
  return out;
}

/** Surface area of a panel, sewn (3D) or flat (2D). */
export function panelArea(panel: Panel, which: 'sewn' | 'flat'): number {
  const idx = panelIndices(panel.rows, panel.cols);
  const p = (k: number): Vec3 =>
    which === 'sewn'
      ? [panel.sewn[k * 3], panel.sewn[k * 3 + 1], panel.sewn[k * 3 + 2]]
      : [panel.flat[k * 2], panel.flat[k * 2 + 1], 0];
  let area = 0;
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [p(idx[t]), p(idx[t + 1]), p(idx[t + 2])];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  }
  return area;
}

/** Length of a panel's left or right edge when laid flat. Seams that sew together must match. */
export function edgeLength(panel: Panel, side: 'left' | 'right'): number {
  const i = side === 'left' ? 0 : panel.cols - 1;
  let len = 0;
  for (let j = 1; j < panel.rows; j++) {
    const a = (j - 1) * panel.cols + i;
    const b = j * panel.cols + i;
    len += Math.hypot(panel.flat[b * 2] - panel.flat[a * 2], panel.flat[b * 2 + 1] - panel.flat[a * 2 + 1]);
  }
  return len;
}

/**
 * Lay the flat pieces out like a pattern pinned to a wall: in order, tops aligned, `perRow` pieces per row,
 * centred on (0, centreY). Returns each piece's offset (added to its flat coordinates).
 */
export function layoutPanels(
  panels: Panel[],
  perRow: number,
  { gap = 0.045, centreY = 0 }: { gap?: number; centreY?: number } = {},
): { offsets: [number, number][]; width: number; height: number } {
  const rowsOf: Panel[][] = [];
  for (let i = 0; i < panels.length; i += perRow) rowsOf.push(panels.slice(i, i + perRow));

  const rowHeights = rowsOf.map((r) => Math.max(...r.map((p) => p.bounds.maxY - p.bounds.minY)));
  const rowWidths = rowsOf.map(
    (r) => r.reduce((w, p) => w + (p.bounds.maxX - p.bounds.minX), 0) + gap * (r.length - 1),
  );
  const width = Math.max(...rowWidths);
  const height = rowHeights.reduce((a, b) => a + b, 0) + gap * 2 * (rowsOf.length - 1);

  const offsets: [number, number][] = [];
  let top = centreY + height / 2;
  rowsOf.forEach((r, ri) => {
    let x = -rowWidths[ri] / 2;
    for (const p of r) {
      offsets.push([x - p.bounds.minX, top - p.bounds.maxY]);
      x += p.bounds.maxX - p.bounds.minX + gap;
    }
    top -= rowHeights[ri] + gap * 2;
  });
  return { offsets, width, height };
}
