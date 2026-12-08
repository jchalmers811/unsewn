// Scroll drives the stage.
// - Cut and unsew are interpolated between story sections by where they sit on screen: the story starts with one length
//   of cloth, the pieces are marked and cut from it, then they sew themselves together as you scroll down (and come
//   apart again, back onto the cloth, as you scroll up).
// - In the dye section, the dye line rises from the hem one pixel for every pixel you scroll, so it keeps pace with
//   the page. The section is sized to the dress's height on screen so the dye reaches the top as it ends.
import { UNDYED } from '../lib/materials/catalogue';
import { type MarkerLayout, createStage } from '../lib/scene/stage';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.querySelector<HTMLCanvasElement>('[data-stage-canvas]')!;
const sections = [...document.querySelectorAll<HTMLElement>('[data-story]')];
const dyeSection = document.querySelector<HTMLElement>('[data-dye]');
const dyeSlug = dyeSection?.dataset.dye ?? 'silk-satin';
const cards = [...document.querySelectorAll<HTMLElement>('.story__card')];
const markerData = document.querySelector<HTMLElement>('[data-marker]')?.dataset.marker;
const marker = markerData ? (JSON.parse(markerData) as MarkerLayout) : undefined;

const stage = createStage(canvas, {
  reducedMotion,
  autoTurn: true,
  initialMaterial: UNDYED.slug,
  initialUnsew: Number(sections[0]?.dataset.unsew ?? 1),
  marker,
  initialCut: Number(sections[0]?.dataset.cut ?? 0),
});

if (!stage) {
  document.querySelector<HTMLElement>('[data-stage-fallback]')!.hidden = false;
  canvas.hidden = true;
}
if (import.meta.env.DEV) Object.assign(window, { unsewnStage: stage });

// Keep the dress clear of the fixed header, and on phones of the story cards over the bottom of the stage.
const phone = matchMedia('(max-width: 47.99rem)');
const header = document.querySelector<HTMLElement>('.scrolly__header');
function fitToLayout() {
  const top = header ? header.offsetHeight / window.innerHeight : 0;
  stage?.setInsets(top, phone.matches ? 0.4 : 0);
  // Room to scroll the dye from hem to top, then a little more so the full dress is seen before moving on.
  if (stage && dyeSection) dyeSection.style.minHeight = `${Math.round(stage.garmentHeightPx() + window.innerHeight * 0.6)}px`;
  queue();
}

let queued = false;

function update() {
  queued = false;
  if (!stage) return;
  const mid = window.innerHeight / 2;
  const points = sections.map((s) => {
    const r = s.getBoundingClientRect();
    return { y: r.top + r.height / 2 - mid, unsew: Number(s.dataset.unsew ?? 0), cut: Number(s.dataset.cut ?? 0) };
  });

  // Interpolate between the two sections either side of the middle of the screen.
  let { unsew, cut } = points[0];
  const last = points.length - 1;
  if (points[last].y <= 0) ({ unsew, cut } = points[last]);
  else {
    for (let i = 0; i < last; i++) {
      if (points[i].y <= 0 && points[i + 1].y > 0) {
        const t = -points[i].y / (points[i + 1].y - points[i].y);
        unsew = points[i].unsew + (points[i + 1].unsew - points[i].unsew) * t;
        cut = points[i].cut + (points[i + 1].cut - points[i].cut) * t;
        break;
      }
    }
  }
  stage.setUnsew(unsew);
  stage.setCut(cut);

  // Phones: cards scroll up over the dress, so fade each one out as it leaves the text area at the bottom.
  for (const card of cards) {
    if (!phone.matches) {
      card.style.opacity = '';
      continue;
    }
    const top = card.getBoundingClientRect().top / window.innerHeight;
    card.style.opacity = String(Math.min(Math.max((top - 0.42) / 0.16, 0), 1));
  }

  // The dye starts as the dye section's top passes the middle of the screen, and rises at scroll speed.
  if (dyeSection) {
    const travelled = mid - dyeSection.getBoundingClientRect().top;
    stage.setTide(dyeSlug, travelled / stage.garmentHeightPx());
  }
}

function queue() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(update);
}

addEventListener('scroll', queue, { passive: true });
addEventListener('resize', fitToLayout);
phone.addEventListener('change', fitToLayout);
fitToLayout();
update();
