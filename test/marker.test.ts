import { describe, expect, it } from 'vitest';
import { exampleDress } from '../src/lib/garment/example-dress.ts';
import { type Point, nestPieces, polygonArea } from '../src/lib/garment/marker.ts';
import { flattenPanel, panelArea } from '../src/lib/garment/pattern.ts';

const panels = exampleDress().map(flattenPanel);
const marker = nestPieces(panels);

/** Where a horizontal line at y crosses a polygon, as [enter, leave] intervals. */
function crossings(poly: Point[], y: number): [number, number][] {
  const xs: number[] = [];
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    if (ay <= y === by <= y) continue;
    xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
  }
  xs.sort((a, b) => a - b);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}

describe('cutting marker', () => {
  it('places every piece, keeping its area', () => {
    expect(marker.placements).toHaveLength(panels.length);
    marker.outlines.forEach((o, i) => expect(polygonArea(o)).toBeCloseTo(panelArea(panels[i], 'flat'), 4));
  });

  it('no two pieces overlap', () => {
    const half = marker.length / 2;
    for (let y = -half; y <= half; y += 0.002) {
      const spans = marker.outlines.flatMap((o) => crossings(o, y)).sort((a, b) => a[0] - b[0]);
      for (let i = 1; i < spans.length; i++) expect(spans[i][0]).toBeGreaterThanOrEqual(spans[i - 1][1] - 1e-6);
    }
  });

  it('every piece lies on the cloth', () => {
    for (const o of marker.outlines) {
      for (const [x, y] of o) {
        expect(Math.abs(x)).toBeLessThanOrEqual(marker.width / 2);
        expect(Math.abs(y)).toBeLessThanOrEqual(marker.length / 2);
      }
    }
  });

  it('keeps the grain: pieces are only ever turned head to toe, and the gores interlock', () => {
    const gores = marker.placements.slice(0, 8);
    expect(gores.some((p) => p.turned)).toBe(true);
    expect(gores.some((p) => !p.turned)).toBe(true);
    // Head to toe beats every gore laid the same way up.
    const sameWay = panels.slice(0, 8).reduce((w, p) => w + (p.bounds.maxX - p.bounds.minX), 0);
    expect(marker.width).toBeLessThan(sameWay);
  });

  it('reports how much of the cloth becomes dress', () => {
    const area = panels.reduce((a, p) => a + panelArea(p, 'flat'), 0);
    expect(marker.pieceArea).toBeCloseTo(area, 4);
    expect(marker.utilisation).toBeCloseTo(area / (marker.width * marker.length), 6);
    expect(marker.utilisation).toBeGreaterThan(0.6);
  });

  it('refuses cloth too narrow for the pieces', () => {
    expect(() => nestPieces(panels, { width: 1 })).toThrow(/width/);
  });
});
