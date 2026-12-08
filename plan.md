# Unsewn: Build Plan

Unsewn is an interactive 3D garment piece for Kate Chalmers's portfolio. It shows one dress. You can dye it in 24 fabrics, 12 realistic and 12 wild, and each new fabric spreads across the dress from wherever you tap. You can also unsew the dress: its seams open and the pieces fly apart and lay flat as the pattern it was cut from. It has two forms. The **lab** is a page you play with, using a picker and a slider. The **scroll story** is a page where the dress unsews as you scroll down and sews itself back up as you scroll back. It's built to show recruiters, in one link, that Kate understands fabric, patterns and 3D garment development, and to make them stop and play. If it works, it becomes a case study in her portfolio (`z_clients/kate-portfolio`).

## 1. What the app is
- **For:** hiring managers and recruiters for fashion product design and development roles, the same readers as the portfolio. It must make sense within 30 seconds with no instructions, on a phone.
- **Job:** a memorable "how did she do that" moment that's clearly about clothing: fabric behaviour (realistic materials), pattern-making (unsew) and 3D garment work (her CLO export).
- **v1 is done when:**
  - One garment (Kate's own CLO dress) shows 24 materials, 12 realistic and 12 wild.
  - Every material change spreads across the dress from a point: tap the dress, or the front waist when picked from the list.
  - The unsew control takes the dress apart into flat pattern pieces and back. In the lab it's a slider; in the scroll story it's the scroll position.
  - It runs smoothly on a mid-range phone, and the first load is under 5 MB.
  - The link remembers the chosen material (`?m=<slug>`).
- **Out of scope for v1:** live cloth physics, AI-generated fabrics, user uploads, more than one garment, accounts, and fibre footprints (moved to Later).

## 2. Platforms and stack
- **Repo:** `z_clients/kate/unsewn`, a public GitHub repo under her sibling's account. It moves to Kate's accounts when it's embedded in the portfolio (M5).
- **Site:** Astro 7 + TypeScript, static output, the same stack as the portfolio, so the scene can be dropped in as a component. No adapter and no CMS.
- **3D:** plain Three.js (0.187) with `WebGLRenderer` and `MeshPhysicalMaterial` (sheen, transmission, iridescence, clearcoat), plus shader code injected through `onBeforeCompile`. No React Three Fiber.
  - All fabric textures are generated in shader code, so there are no image downloads.
  - The only big downloads are three.js and, from M4, the garment `.glb`.
- **One scene, two drivers:** `Stage` exposes `setUnsew(0..1)` and `setMaterial(slug, origin?)`. The lab's slider and picker call it, and the scroll story calls it from the scroll position. Nothing else talks to Three.js.
- **Hosting (preview):** GitHub Pages from a GitHub Actions workflow, `noindex`. It moves to Kate's Cloudflare when it joins the portfolio.
- **Testing:**
  - **Vitest:** pattern geometry (flattened panels keep their area within 5%, and seams that sew together have matching lengths within 3%), the layout, and the material catalogue (24 entries, 12 per kind, unique slugs, every ready material has a swatch and a shader).
  - **Playwright smoke (M3):** the lab and the scroll story render, the canvas isn't blank, and there's no horizontal scroll at 375 px.
  - Run tests from PowerShell (vitest under Git Bash gives false failures on this machine).
- **Commands:** `npm run dev`, `npm run build`, `npm run preview`, `npm run check` (astro check), `npm test` (vitest).

## 3. Data and privacy
- No accounts, no database, no cookies, no analytics in the preview.
- **Kathmandu:** nothing from her current employer, ever. The garment is Kate's own design.
- The garment file and all copy live in the repo. The scroll story's text is placeholder until Kate rewrites it.

## 4. Design system and redesign readiness
**Source of truth:** code until v1. Kate's design leads from M6, together with the portfolio's redesign (portfolio plan M6). Code stays the truth for what's built.
**Tokens:**
- `src/design/tokens.json` (W3C) is **copied from the portfolio**: same paths and the same `--ts-*` / `--site-*` names, so the embed looks native.
- `scripts/build-tokens.mjs` generates `src/design/tokens.css` on `predev` and `prebuild`.
- Unsewn adds **stage tokens** under `site.stage.*` (`--site-stage-*`): backdrop, floor glow, the text and muted text on the stage, and the translucent panel and border. Fabrics read best on a soft dark backdrop.
- The 3D scene reads its backdrop and floor colours from the same CSS custom properties at runtime, so one token change restyles both.

**Naming:**
- Tokens by role, as in the portfolio.
- **Components:** `Stage`, `MaterialPicker`, `SwatchButton`, `MaterialInfo`, `UnsewSlider`, `StorySection` (scroll story), and `Button` (copied from the portfolio).
- Pages use only components and tokens.

**Accessibility labels:**
- Every swatch is a button with the fabric's name and `aria-pressed`, and the slider has a label and a value text.
- The current material is announced through a polite live region.
- These labels also name the layers in an SVG export and act as test selectors.

**Component gallery:** dev-only `/dev/gallery`: every component in every state, plus colour, stage and type swatches. Built in M3.
**Capturable screens:**
- It's a website, so every page can be captured.
- The example dress is the sample data until Kate's garment arrives, and `?m=` opens any material.
- `?capture` (M5) records a turntable video, for LinkedIn and the portfolio.

**Design export route:** screenshots of both pages at phone and desktop widths, plus the turntable videos (M5). An SVG export of the UI chrome only if Kate wants to redesign it in Illustrator or Figma.
**Hand-back route:** token changes come back as a `tokens.json` diff, swatch art (if Kate draws her own) as SVG files keyed by material slug, and page designs as images.
**Brand basics:**
- The working name is **Unsewn**, credited "A material study by Kate Chalmers".
- It uses the portfolio's look: Inter Tight, black and white, pill buttons, on a dark stage.
- Open decisions live in `docs/brand.md`.

**Dark mode:** the stage is always dark, and the UI around it follows the portfolio, which is light for now. A true light/dark switch is decided at M6.
**Illustrations and share assets:** the social share image and favicon get generated from a stage screenshot in M5. No illustrations.

**Motion and fallbacks:**
- **Reduced motion:** materials swap instantly, there's no auto-turn, and material animation (lava flow, chrome ripple) is frozen. Unsew still follows the slider or scroll, because the user is driving it.
- **No WebGL:** a still image (M5; text until then) and the material list.
- **Quality:** pixel ratio drops to 1 if the frame rate falls.

## 5. Screens
- **Lab (`/lab/`):**
  - A full-screen stage with the wordmark and credit top left, and a link to the scroll story top right.
  - Bottom panel: `MaterialInfo` (name, Realistic/Wild badge, one-line note), `MaterialPicker` (swatches grouped Realistic and Wild), and `UnsewSlider` (Sewn ↔ Pattern).
  - Hint line: "Drag to turn · Tap the dress to dye it".
  - Tapping the dress dyes it in the next material, starting from where you tapped.
- **Scroll story (`/`, the home page since 2026-12-08):** about cutting the pieces from the cloth, then the pieces coming together, then the colour.
  - It opens on an empty stage. Scrolling draws the pattern pieces in a white line, nested head to toe as they'd be cut for the least waste (no cloth is shown); they fill in with **undyed silk** (a base material outside the 24) from the top down, the line fades, and the card quotes the share of cloth used; then the pieces lift off and travel to the pattern layout (`Stage.setCut`, 1 → 0).
  - Scrolling sews them together: unsew is interpolated between sections, from 1 to 0.5 to 0.
  - In the **dye section**, satin dye wicks up from the hem, tied to the scroll. The dye line rises one on-screen pixel per pixel scrolled, and scrolling back drains it. The section is sized to the dress's on-screen height (`Stage.garmentHeightPx()`), so the dye reaches the top as the section ends.
  - On phones, the cards fade as they scroll up into the dress's area, and the dye section's card stays put while the dye rises.
  - It ends with a link to the lab.
- **`/dev/gallery` (M3):** components and tokens.
- **Empty and error states:** no WebGL shows the fallback text and the list of materials.

## 6. Data model
- **Garment (`src/lib/garment/`):** a list of **panels**. Each panel has a name, a 3D grid of points (rows top to bottom, columns left to right as seen from outside) and is flattened to 2D by unrolling each row and measuring the centre line's length. The mesh gets these attributes:
  - `position`: sewn 3D
  - `aFlat`: position in the pattern layout
  - `aCentre` / `aFlatCentre`: panel centroid, sewn and laid out
  - `aTurn`: the rotation (axis and angle) that turns the panel to face the viewer
  - `aOut`: the direction the panel moves when the seams open
  - `aPanel`: stagger order, 0 to 1
  - `aFabric`: fabric coordinates in metres, so the grain runs the same way on every piece
  - `aSeam`: distance to the nearest seam or hem in metres, used for seam shading and topstitching
- **Example garment:** a sleeveless princess-seam dress (8 panels and 2 straps), generated in code. **Kate's garment (M4):** her CLO export, flattened the same way. If her export keeps the 2D pattern layout as UVs, we use her real pattern instead.
- **Materials (`src/lib/materials/catalogue.ts`):** `slug`, `name`, `kind` (`realistic | wild`), `note` (one line), `swatch` (CSS background for the button), `edge` (dye-front glow colour) and `status` (`ready | planned`). The physical settings and shader code for each ready material are in `src/lib/materials/library.ts`.
- **The 24 (Kate to review):**
  - **Realistic:** silk satin, crushed velvet, organza, raw denim, cable knit, sequins, washed linen, corduroy, bouclé, broderie lace, Tencel twill, lamé.
  - **Wild:** liquid chrome, holographic foil, molten lava, glass, living moss, water, nebula, neon wireframe, glitch, marble, thermal camera, soap film.

## 7. Milestones
### M0: Project setup (2026-12-06)
- [x] Folder, Astro 7 + TypeScript, Vitest
- [x] Tokens copied from the portfolio, plus stage tokens; Inter Tight bundled
- [x] `git init`; Pages workflow (`.github/workflows/pages.yml`: test, check, build; deploy from `main`; `noindex`)
- [x] Public GitHub repo created and pushed; Pages turned on (2026-12-08)
### M1: Prototype (2026-12-06)
- [x] Example princess-seam dress: panels, flattening, layout (with tests)
- [x] Stage: lighting, drag to turn, tap to dye, framing that follows unsew, quality fallback
- [x] 6 materials (silk satin, crushed velvet, organza; liquid chrome, holographic foil, molten lava) with the spreading-dye transition
- [x] Unsew: seams open, pieces turn to face you and lay flat as the pattern
- [x] Lab page and scroll-story page
- [ ] Show Kate and get a reaction: does it "wow"?
### M2: All 24 materials
- [ ] The other 18 materials; Kate reviews the list and the notes
- [ ] `?m=` link state; the swatch picker scrolls well on a phone
### M3: Gallery, tests, performance
- [ ] `/dev/gallery`
- [ ] Playwright smoke (desktop and phone); CI workflow
- [ ] Mid-range phone check: smooth, < 5 MB first load
### M4: Kate's garment
- [ ] **Early, during M1–M2:** one test export from CLO to check what survives (pattern pieces as separate meshes? 2D layout in UVs?)
- [ ] Import her dress (glTF → the same panel format); her pattern replaces the example
### M5: Into the portfolio
- [ ] Case study in the portfolio with the scroll story embedded; the lab linked
- [ ] `?capture` turntable video; share image; no-WebGL still image
- [ ] Repo and hosting move to Kate's accounts
### M6: Redesign
- [ ] Tokens and UI restyled from Kate's design, together with the portfolio's redesign
### Later
- [ ] Fibre footprint per realistic fabric (low/medium/high for water, CO₂, end of life and microplastics; each rating sourced and signed off by Kate; joke footprints for the wild ones)
- [ ] Drape swap: Kate simulates the same dress in different fabrics in CLO; changing fabric changes how it hangs
- [ ] Bloom/glow pass for emissive materials (lava, neon), if phones can afford it

## 8. Decisions log (2026-12-06)
| Topic | Decision |
|---|---|
| Concept | Material lab (A) + unsew (B) in v1; drape swap (C) later; footprint (D) moved to Later; AI fabrics (E) out |
| Audience | Hiring managers and recruiters; works in 30 s with no instructions, on a phone |
| Garment | One hero garment; Kate's own CLO design, never Kathmandu; the prototype uses a generated example |
| Materials | 24: 12 realistic, 12 wild |
| Where it lives | Own repo at `z_clients/kate/unsewn`; standalone preview; becomes a portfolio case study if it works |
| v1 done | One garment, 24 materials with the dye transition, unsew, smooth on a mid-range phone, < 5 MB, link remembers the material |
| Out of v1 | Cloth physics, AI fabrics, uploads, multiple garments, accounts, footprints |
| Name | Unsewn |
| Stack | Astro 7 + TypeScript + plain Three.js island |
| Materials tech | `MeshPhysicalMaterial` + injected shader code; procedural textures, no image downloads |
| Example garment | Generated 8-panel princess-seam dress with 2 straps, cut so panels flatten exactly |
| CLO risk | Ask Kate for a test export early, to check unsew works with her files |
| Hosting | Public repo under her sibling's account, GitHub Pages preview (`noindex`); moves to Kate's Cloudflare at M5 |
| Look | Portfolio tokens copied, plus `site.stage.*`; dark stage; code leads until M6 |
| Components | Stage, MaterialPicker, SwatchButton, MaterialInfo, UnsewSlider, StorySection; `/dev/gallery`; `?capture` turntable |
| Accessibility | Keyboard picker with names and live region; reduced motion = instant swaps; no-WebGL fallback |
| Performance | Smooth on a mid-range phone; < 5 MB; automatic quality drop |
| Testing | Vitest (geometry, catalogue) now; Playwright smoke at M3 |
| Prototype scope | Example dress, 6 materials (3 + 3), dye transition, unsew |
| Scroll version | A second page where scroll drives unsew (down = unsew, up = sew). Built on the same `Stage` API as the lab and included in the prototype; it's the likely format for the portfolio case study |
| Framing (during M1) | `Stage.setInsets(top, bottom)` keeps the garment clear of overlaid UI (headers; story cards on phones). The pattern layout uses 2 rows when the free area is narrower than 1.1:1 |
| Dye timing (during M1) | 2.2 s, eased in and out, so you see where it starts |
| Scroll story arc (2026-12-06) | Focus on the pieces coming together: start flat in undyed silk, sew up by scroll, then dye bleeds up from the hem at scroll speed (`Stage.setTide`). Replaces the unsew → velvet → lava arc |
| Auto-turn (2026-12-06) | Only once sewn, so pieces come together facing the viewer |
| Home page (2026-12-08) | The scroll story is the home page (`/`); the lab moves to `/lab/` |
| Cutting (2026-12-08) | The story starts with the pieces drawn in a white line where a marker nests them head to toe (grain kept, 180° turns only; `nestPieces()` at build time), then filled in with silk. No sheet of cloth is shown (tried and dropped the same day). The example dress uses 68% of the cloth; the flared gores limit it |
| Story cards (2026-12-08) | 30rem wide (was 26rem), 2px border (was 1px) |

## 9. Still open
1. **Kate's CLO export:** what a glTF export from CLO keeps (separate pattern pieces, 2D layout as UVs). Blocks M4.
2. **The 24 materials:** the list above is a proposal; Kate reviews names and notes. Blocks M2.
3. **Scroll-story copy:** placeholder text until Kate writes her own. Blocks M5.
4. **Name:** "Unsewn" is the working name; Kate may want her own. Blocks M5.
5. **Lab or scroll story in the portfolio:** which one is embedded in the case study and which is linked. Decide after Kate sees the prototype.
