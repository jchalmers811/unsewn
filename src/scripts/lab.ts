// Wires the lab's controls to the stage.
import { READY, materialBySlug } from '../lib/materials/catalogue';
import { createStage } from '../lib/scene/stage';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.querySelector<HTMLCanvasElement>('[data-stage-canvas]')!;
const swatches = [...document.querySelectorAll<HTMLButtonElement>('[data-material]')];
const slider = document.querySelector<HTMLInputElement>('[data-unsew]')!;
const info = {
  kind: document.querySelector<HTMLElement>('[data-info-kind]')!,
  name: document.querySelector<HTMLElement>('[data-info-name]')!,
  note: document.querySelector<HTMLElement>('[data-info-note]')!,
};

let current = READY[0].slug;

const stage = createStage(canvas, {
  reducedMotion,
  autoTurn: true,
  initialMaterial: current,
  // Tapping the dress dyes it in the next fabric, from where you tapped.
  onTap: (origin) => {
    const i = READY.findIndex((m) => m.slug === current);
    choose(READY[(i + 1) % READY.length].slug, origin);
  },
});

if (!stage) {
  document.querySelector<HTMLElement>('[data-stage-fallback]')!.hidden = false;
  canvas.hidden = true;
}

function choose(slug: string, origin?: Parameters<NonNullable<typeof stage>['setMaterial']>[1]) {
  const m = materialBySlug(slug);
  if (!m) return;
  current = slug;
  stage?.setMaterial(slug, origin);
  for (const s of swatches) s.setAttribute('aria-pressed', String(s.dataset.material === slug));
  info.kind.textContent = m.kind === 'realistic' ? 'Realistic' : 'Wild';
  info.name.textContent = m.name;
  info.note.textContent = m.note;
}

// Keep the dress clear of the header laid over the top of the stage.
const header = document.querySelector<HTMLElement>('.lab__header');
const fitToLayout = () => stage?.setInsets(header ? header.offsetHeight / canvas.clientHeight : 0, 0.04);
addEventListener('resize', fitToLayout);
fitToLayout();

for (const s of swatches) s.addEventListener('click', () => choose(s.dataset.material!));

slider.addEventListener('input', () => {
  const v = Number(slider.value);
  stage?.setUnsew(v / 100);
  slider.setAttribute('aria-valuetext', v === 0 ? 'Sewn' : v === 100 ? 'Laid flat as the pattern' : `${v}% unsewn`);
});
