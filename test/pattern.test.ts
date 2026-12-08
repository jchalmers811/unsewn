import { describe, expect, it } from 'vitest';
import { EXAMPLE_SEAMS, exampleDress } from '../src/lib/garment/example-dress.ts';
import { buildFlat, buildGarment } from '../src/lib/garment/mesh.ts';
import { edgeLength, flattenPanel, layoutPanels, panelArea } from '../src/lib/garment/pattern.ts';

const panels = exampleDress().map(flattenPanel);

describe('flattening', () => {
  it('a cylinder gore flattens to an exact rectangle', () => {
    const grid = [0, 0.5, 1].map((y) =>
      [0, 1, 2, 3, 4].map((i): [number, number, number] => {
        const t = Math.PI / 2 - (i / 4) * 0.5;
        return [Math.cos(t), -y, Math.sin(t)];
      }),
    );
    const p = flattenPanel({ name: 'gore', grid, stitched: { left: true, right: true, bottom: false } });
    expect(p.bounds.maxX - p.bounds.minX).toBeCloseTo(0.5, 2);
    expect(p.bounds.maxY - p.bounds.minY).toBeCloseTo(1, 6);
    expect(panelArea(p, 'flat')).toBeCloseTo(panelArea(p, 'sewn'), 6);
  });

  it.each(panels.map((p) => [p.name, p] as const))('%s keeps its area within 5%% when laid flat', (_, p) => {
    const sewn = panelArea(p, 'sewn');
    const flat = panelArea(p, 'flat');
    expect(Math.abs(flat - sewn) / sewn).toBeLessThan(0.05);
  });

  it.each(EXAMPLE_SEAMS)('seam %i→%i: both edges are the same length within 3%%', (a, b) => {
    const right = edgeLength(panels[a], 'right');
    const left = edgeLength(panels[b], 'left');
    expect(Math.abs(right - left) / Math.max(right, left)).toBeLessThan(0.03);
  });

  it('distance to the nearest seam is zero on stitched edges and positive inside', () => {
    const p = panels[0];
    const mid = Math.floor(p.rows / 2) * p.cols;
    expect(p.seam[mid]).toBe(0);
    expect(p.seam[mid + Math.floor(p.cols / 2)]).toBeGreaterThan(0.02);
  });
});

describe('the example dress', () => {
  it('has 8 panels and 2 straps', () => {
    expect(panels.map((p) => p.name)).toEqual([
      'Centre back',
      'Side back right',
      'Side right',
      'Side front right',
      'Centre front',
      'Side front left',
      'Side left',
      'Side back left',
      'Strap left',
      'Strap right',
    ]);
  });

  it('panels go round the body without overlapping: the centre front faces +z, the centre back −z', () => {
    const g = buildGarment(panels);
    const outOf = (name: string) => {
      const i = panels.findIndex((p) => p.name === name);
      const v = panels.slice(0, i).reduce((n, p) => n + p.rows * p.cols, 0);
      return [g.out[v * 3], g.out[v * 3 + 1], g.out[v * 3 + 2]];
    };
    expect(outOf('Centre front')[2]).toBeGreaterThan(0.95);
    expect(outOf('Centre back')[2]).toBeLessThan(-0.95);
    expect(outOf('Strap left')[1]).toBeGreaterThan(0.7);
  });

  it('every panel turns to face the viewer: rotating its normal by its turn gives +z', () => {
    const g = buildGarment(panels);
    let v = 0;
    for (const p of panels) {
      const [x, y, z, a] = g.turn.slice(v * 4, v * 4 + 4);
      const n = [g.out[v * 3], g.out[v * 3 + 1], g.out[v * 3 + 2]];
      // Rodrigues' rotation, as in the shader.
      const kxn = [y * n[2] - z * n[1], z * n[0] - x * n[2], x * n[1] - y * n[0]];
      const kdn = x * n[0] + y * n[1] + z * n[2];
      const r = [0, 1, 2].map((d) => n[d] * Math.cos(a) + kxn[d] * Math.sin(a) + [x, y, z][d] * kdn * (1 - Math.cos(a)));
      expect(r[2]).toBeCloseTo(1, 4);
      v += p.rows * p.cols;
    }
  });
});

describe('layout', () => {
  it('pieces in a row do not overlap and tops line up', () => {
    const { offsets } = layoutPanels(panels, 10);
    for (let i = 1; i < panels.length; i++) {
      const prevRight = offsets[i - 1][0] + panels[i - 1].bounds.maxX;
      const left = offsets[i][0] + panels[i].bounds.minX;
      expect(left).toBeGreaterThan(prevRight);
      expect(offsets[i][1] + panels[i].bounds.maxY).toBeCloseTo(offsets[0][1] + panels[0].bounds.maxY, 6);
    }
  });

  it('is centred on the requested point, in one row or two', () => {
    for (const perRow of [10, 5]) {
      const f = buildFlat(panels, perRow, 0.9);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < f.flat.length; k += 3) {
        minX = Math.min(minX, f.flat[k]);
        maxX = Math.max(maxX, f.flat[k]);
        minY = Math.min(minY, f.flat[k + 1]);
        maxY = Math.max(maxY, f.flat[k + 1]);
      }
      expect((minX + maxX) / 2).toBeCloseTo(0, 6);
      expect((minY + maxY) / 2).toBeCloseTo(0.9, 6);
    }
  });

  it('two rows make the layout narrower and taller', () => {
    const one = buildFlat(panels, 10, 0);
    const two = buildFlat(panels, 5, 0);
    expect(two.width).toBeLessThan(one.width * 0.7);
    expect(two.height).toBeGreaterThan(one.height * 1.5);
  });
});
