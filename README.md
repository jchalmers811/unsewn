# Unsewn

An interactive 3D garment for Kate Chalmers's portfolio. Dye one dress in different fabrics (each spreads from where
you tap), and unsew it into its flat pattern pieces. Two pages share one scene:

- **Scroll story** (`/`, the home page): a white line draws the dress's pieces (nested head to toe
  as they'd be cut, for the least waste), they fill in with undyed silk and fly to the pattern layout, they sew themselves together as you scroll, then dye wicks up from
  the hem at the speed you scroll.
- **Lab** (`/lab/`): fabric picker, tap to dye, an Unsew slider.

The plan, decisions and milestones are in [plan.md](plan.md).

## Commands (run from PowerShell)

| Command | What it does |
| --- | --- |
| `npm install` | Install |
| `npm run dev` | Dev server |
| `npm run build` | Static build into `dist/` |
| `npm run preview` | Serve the build |
| `npm run check` | `astro check` (types) |
| `npm test` | Vitest: pattern geometry, the cutting marker and the material catalogue |

## How it fits together

```
src/lib/garment/    pattern.ts (flatten panels, layout), marker.ts (nest the pieces on the cloth), example-dress.ts
                    (the generated dress), mesh.ts (vertex data)
src/lib/materials/  catalogue.ts (the 24), shaders.ts (GLSL per material + shared unsew/dye/seam code), library.ts
src/lib/scene/      stage.ts: the only code that talks to three.js; pages call setMaterial(), setTide(), setUnsew(),
                    setCut()
src/scripts/        lab.ts and scroll-story.ts wire the pages to the stage
src/design/         tokens.json (copied from the portfolio, plus site.stage.*) → tokens.css
```

### Adding a material

1. Set its catalogue entry in `src/lib/materials/catalogue.ts` to `status: 'ready'` (it needs a `swatch` and `edge`).
2. Add its physical settings and any GLSL snippets to `SHADERS` in `src/lib/materials/shaders.ts`. The comment at the
   top of that file lists the injection points and what each snippet can read.
3. `npm test` checks that every ready material has shader settings.

### The garment

Each panel is a grid of sewn 3D points; `flattenPanel()` unrolls it into its 2D pattern piece. The shader morphs every
vertex between the two. Tests check that pieces keep their area when laid flat and that seams that sew together are
the same length. Kate's CLO dress replaces the example in M4.

### The cutting marker

`nestPieces()` lays every piece on one length of cloth, grain parallel to the selvedge, so pieces only ever turn 180°.
Each piece slides in against the ones already down, both ways up, and the placement that leaves the least empty cloth
wins, so the flared gores end up head to toe. The home page runs it at build time and quotes the share of cloth used
(68% for the example dress: its flared hems leave diamond-shaped gaps that no nesting can fill). Tests check that no
two pieces overlap and that every piece lies on the cloth.
