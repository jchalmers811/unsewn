// The 24 materials (plan.md §6). Names and notes are a proposal for Kate to review.
// `swatch` is the CSS background for the picker button; `edge` is the glow colour of the dye front.
// Physical settings and shader code for ready materials live in library.ts.

export type MaterialKind = 'realistic' | 'wild';

export interface MaterialEntry {
  slug: string;
  name: string;
  kind: MaterialKind;
  note: string;
  swatch: string;
  edge: string;
  status: 'ready' | 'planned';
}

export const MATERIALS: MaterialEntry[] = [
  // Realistic
  {
    slug: 'silk-satin',
    name: 'Silk satin',
    kind: 'realistic',
    note: 'Long floats on the face catch the light in streaks that run along the grain.',
    swatch: 'linear-gradient(120deg, #0b3d33 10%, #2f9c80 45%, #0e4a3e 60%, #1b6b58 90%)',
    edge: '#7de0c2',
    status: 'ready',
  },
  {
    slug: 'crushed-velvet',
    name: 'Crushed velvet',
    kind: 'realistic',
    note: 'Pile pressed in every direction, so the colour shifts from deep to bright as it turns.',
    swatch: 'radial-gradient(circle at 30% 30%, #b8325a, #5a0f26 55%, #2a0612)',
    edge: '#ff6f96',
    status: 'ready',
  },
  {
    slug: 'organza',
    name: 'Organza',
    kind: 'realistic',
    note: 'A sheer, crisp plain weave in silk: you can see straight through to the back panels.',
    swatch: 'linear-gradient(135deg, rgba(246, 205, 208, 0.9), rgba(255, 240, 240, 0.5) 50%, rgba(240, 190, 196, 0.85))',
    edge: '#ffd9dd',
    status: 'ready',
  },
  { slug: 'raw-denim', name: 'Raw denim', kind: 'realistic', note: 'Indigo warp, white weft, a 3×1 twill.', swatch: '#24324f', edge: '#8fb0e8', status: 'planned' },
  { slug: 'cable-knit', name: 'Cable knit', kind: 'realistic', note: 'Crossed stitches in chunky yarn.', swatch: '#d9cdb8', edge: '#fff3dc', status: 'planned' },
  { slug: 'sequins', name: 'Sequins', kind: 'realistic', note: 'Thousands of tiny mirrors, each at its own angle.', swatch: '#b9a26a', edge: '#ffe9a8', status: 'planned' },
  { slug: 'washed-linen', name: 'Washed linen', kind: 'realistic', note: 'Slubby yarns and a soft, broken-in crumple.', swatch: '#cbbfa8', edge: '#f4ead6', status: 'planned' },
  { slug: 'corduroy', name: 'Corduroy', kind: 'realistic', note: 'Cut-pile ribs called wales.', swatch: '#8a5a2b', edge: '#e8b47a', status: 'planned' },
  { slug: 'boucle', name: 'Bouclé', kind: 'realistic', note: 'Looped yarns give a nubbly surface.', swatch: '#efe8dc', edge: '#ffffff', status: 'planned' },
  { slug: 'broderie-lace', name: 'Broderie lace', kind: 'realistic', note: 'Cotton with embroidered cut-outs.', swatch: '#f6f3ee', edge: '#ffffff', status: 'planned' },
  { slug: 'tencel-twill', name: 'Tencel twill', kind: 'realistic', note: 'Lyocell from wood pulp, fluid and matte.', swatch: '#6b7a5c', edge: '#c9dcae', status: 'planned' },
  { slug: 'lame', name: 'Lamé', kind: 'realistic', note: 'Metallic yarns woven through.', swatch: '#c9a64a', edge: '#ffe08a', status: 'planned' },

  // Wild
  {
    slug: 'liquid-chrome',
    name: 'Liquid chrome',
    kind: 'wild',
    note: 'A mirror that never quite settles. Not machine washable.',
    swatch: 'linear-gradient(160deg, #f4f4f6 0%, #8d8f99 30%, #ffffff 48%, #3a3b42 70%, #c9cad2 100%)',
    edge: '#ffffff',
    status: 'ready',
  },
  {
    slug: 'holographic-foil',
    name: 'Holographic foil',
    kind: 'wild',
    note: 'Thin-film interference: the colour depends on where you stand.',
    swatch: 'linear-gradient(120deg, #ff9ad5, #a0c4ff 30%, #9bf6c4 55%, #fdffb6 75%, #ffb3a7)',
    edge: '#e6c8ff',
    status: 'ready',
  },
  {
    slug: 'molten-lava',
    name: 'Molten lava',
    kind: 'wild',
    note: 'A cooling crust over something very hot. Dry clean only, from a distance.',
    swatch: 'radial-gradient(circle at 40% 60%, #ffcf5a, #ff5a14 25%, #3b130b 55%, #160805)',
    edge: '#ff8a2a',
    status: 'ready',
  },
  { slug: 'glass', name: 'Glass', kind: 'wild', note: 'Clear, heavy, and it would shatter.', swatch: '#cfe7ee', edge: '#ffffff', status: 'planned' },
  { slug: 'living-moss', name: 'Living moss', kind: 'wild', note: 'Needs watering.', swatch: '#4d6b2a', edge: '#b6e36a', status: 'planned' },
  { slug: 'water', name: 'Water', kind: 'wild', note: 'A dress-shaped wave.', swatch: '#2a7fb8', edge: '#a8e6ff', status: 'planned' },
  { slug: 'nebula', name: 'Nebula', kind: 'wild', note: 'Gas and stars, light-years deep.', swatch: '#2b1a4f', edge: '#d39bff', status: 'planned' },
  { slug: 'neon-wireframe', name: 'Neon wireframe', kind: 'wild', note: 'The mesh itself, lit up.', swatch: '#0a0a12', edge: '#39ffd2', status: 'planned' },
  { slug: 'glitch', name: 'Glitch', kind: 'wild', note: 'A dress that failed to load.', swatch: '#ff00aa', edge: '#00ffee', status: 'planned' },
  { slug: 'marble', name: 'Marble', kind: 'wild', note: 'Carrara, veined, impossible to sit in.', swatch: '#ecebe6', edge: '#ffffff', status: 'planned' },
  { slug: 'thermal-camera', name: 'Thermal camera', kind: 'wild', note: 'What the dress looks like to a heat sensor.', swatch: '#ff7b00', edge: '#ffef5a', status: 'planned' },
  { slug: 'soap-film', name: 'Soap film', kind: 'wild', note: 'A bubble, about to pop.', swatch: '#d8f0ff', edge: '#ffffff', status: 'planned' },
];

export const READY = MATERIALS.filter((m) => m.status === 'ready');

/** Undyed silk: the scroll story's starting cloth. Not one of the 24, and not in the picker. */
export const UNDYED: MaterialEntry = {
  slug: 'undyed-silk',
  name: 'Undyed silk',
  kind: 'realistic',
  note: 'Silk satin straight off the loom, before any dye.',
  swatch: 'linear-gradient(120deg, #d9cfbd 10%, #f4eee3 45%, #ddd3c2 60%, #ebe3d5 90%)',
  edge: '#ffffff',
  status: 'ready',
};

export function materialBySlug(slug: string): MaterialEntry | undefined {
  return slug === UNDYED.slug ? UNDYED : MATERIALS.find((m) => m.slug === slug);
}
