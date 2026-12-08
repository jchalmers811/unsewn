// Builds three.js materials from shaders.ts: MeshPhysicalMaterial plus the injected unsew, dye and seam code.

import * as THREE from 'three';
import { materialBySlug } from './catalogue.ts';
import {
  FRAGMENT_DYE,
  FRAGMENT_EDGE,
  FRAGMENT_HEADER,
  FRAGMENT_SEAMS,
  SHADERS,
  VERTEX_HEADER,
  VERTEX_UNSEW,
} from './shaders.ts';

/** Uniforms shared by every garment material. */
export interface SharedUniforms {
  uTime: THREE.IUniform<number>;
  uUnsew: THREE.IUniform<number>;
  /** The cutting: 1 = pieces nested on the cloth, 0 = laid out as the pattern (see VERTEX_CUT). */
  uCut: THREE.IUniform<number>;
  /** While the cut pieces fill in: anything below this height (metres) isn't there yet. */
  uFillLine: THREE.IUniform<number>;
}

/** Per-material uniforms that drive the dye transition. */
export interface DyeUniforms {
  uOrigin: THREE.IUniform<THREE.Vector3>;
  uRadius: THREE.IUniform<number>;
  /** 1: the incoming material (shows inside the dye front); -1: outgoing (outside); 0: no transition. */
  uSign: THREE.IUniform<number>;
  uEdge: THREE.IUniform<THREE.Color>;
}

export interface GarmentMaterial {
  slug: string;
  material: THREE.MeshPhysicalMaterial;
  dye: DyeUniforms;
  animated: boolean;
}

const after = (src: string, include: string, code: string) => {
  const tag = `#include <${include}>`;
  if (!src.includes(tag)) throw new Error(`three.js shader has no ${tag}; the injection points need updating`);
  return src.replace(tag, `${tag}\n${code}`);
};

export function createGarmentMaterial(slug: string, shared: SharedUniforms): GarmentMaterial {
  const spec = SHADERS[slug];
  const entry = materialBySlug(slug);
  if (!spec || !entry) throw new Error(`No shader for material "${slug}"`);

  const material = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide });
  material.setValues(spec.physical as THREE.MeshPhysicalMaterialParameters);
  material.name = slug;

  const dye: DyeUniforms = {
    uOrigin: { value: new THREE.Vector3() },
    uRadius: { value: 0 },
    uSign: { value: 0 },
    uEdge: { value: new THREE.Color(entry.edge) },
  };

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, dye);

    let vs = VERTEX_HEADER + shader.vertexShader;
    vs = vs.replace('#include <beginnormal_vertex>', VERTEX_UNSEW);
    vs = vs.replace('#include <begin_vertex>', 'vec3 transformed = unsewPosition;');
    shader.vertexShader = vs;

    let fs = shader.fragmentShader;
    fs = after(fs, 'common', FRAGMENT_HEADER);
    fs = after(fs, 'clipping_planes_fragment', FRAGMENT_DYE);
    fs = after(fs, 'color_fragment', (spec.color ?? '') + FRAGMENT_SEAMS);
    fs = after(fs, 'roughnessmap_fragment', spec.roughness ?? '');
    fs = after(fs, 'normal_fragment_maps', spec.normal ?? '');
    fs = after(fs, 'emissivemap_fragment', (spec.emissive ?? '') + FRAGMENT_EDGE);
    shader.fragmentShader = fs;
  };
  // Programs are cached by this key, so each material's own snippets get their own program.
  material.customProgramCacheKey = () => `unsewn:${slug}`;

  return { slug, material, dye, animated: spec.animated ?? false };
}
