import { describe, expect, it } from 'vitest';
import { MATERIALS, READY, UNDYED, materialBySlug } from '../src/lib/materials/catalogue.ts';
import { SHADERS } from '../src/lib/materials/shaders.ts';

describe('material catalogue', () => {
  it('has 24 materials, 12 realistic and 12 wild', () => {
    expect(MATERIALS).toHaveLength(24);
    expect(MATERIALS.filter((m) => m.kind === 'realistic')).toHaveLength(12);
    expect(MATERIALS.filter((m) => m.kind === 'wild')).toHaveLength(12);
  });

  it('slugs are unique and URL-safe', () => {
    const slugs = MATERIALS.map((m) => m.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('every ready material has a swatch, an edge colour and shader settings', () => {
    expect(READY.length).toBeGreaterThanOrEqual(6);
    for (const m of READY) {
      expect(m.swatch).not.toBe('');
      expect(m.edge).toMatch(/^#[0-9a-f]{6}$/i);
      expect(SHADERS[m.slug], m.slug).toBeDefined();
    }
  });

  it('undyed silk (the scroll story base) has shader settings but is not one of the 24', () => {
    expect(SHADERS[UNDYED.slug]).toBeDefined();
    expect(MATERIALS.map((m) => m.slug)).not.toContain(UNDYED.slug);
    expect(materialBySlug(UNDYED.slug)).toBe(UNDYED);
  });

  it('the prototype has realistic and wild materials', () => {
    expect(READY.some((m) => m.kind === 'realistic')).toBe(true);
    expect(READY.some((m) => m.kind === 'wild')).toBe(true);
  });
});
