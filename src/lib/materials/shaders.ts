// GLSL for the garment, injected into three.js's MeshPhysicalMaterial (see library.ts). Plain strings so tests can
// import this without a GPU.
//
// Every material gets the shared parts: the unsew morph (vertex), the dye-spread transition, seam shading and
// topstitching (fragment). Each material can add snippets that run at fixed points of the physical shader:
//   color     after <color_fragment>        — set diffuseColor (rgb, a)
//   roughness after <roughnessmap_fragment> — set roughnessFactor
//   normal    after <normal_fragment_maps>  — perturb `normal` (view space), usually with unsewBump()
//   emissive  after <emissivemap_fragment>  — add to totalEmissiveRadiance
// Snippets can read vRest (sewn position, metres), vFabric (fabric coordinates, metres), vSeam, uTime,
// vViewPosition, and call snoise(vec3) / fbm(vec3). Variables declared in an earlier snippet are visible in later ones.

export interface MaterialShader {
  /** MeshPhysicalMaterial parameters. Colours as hex strings. */
  physical: Record<string, number | string | boolean | number[]>;
  color?: string;
  roughness?: string;
  normal?: string;
  emissive?: string;
  /** Uses uTime, so it moves (frozen when the reader prefers reduced motion). */
  animated?: boolean;
}

// Simplex noise, Ashima Arts / Stefan Gustavson (MIT).
const NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 10.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm(vec3 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) { s += a * snoise(p); p *= 2.03; a *= 0.5; }
  return s;
}
`;

export const VERTEX_HEADER = /* glsl */ `
uniform float uUnsew;
uniform float uCut;
attribute vec4 aMarker;
varying float vOnCloth;
varying float vFillY;
attribute vec3 aFlat;
attribute vec3 aFlatCentre;
attribute vec3 aCentre;
attribute vec3 aOut;
attribute vec4 aTurn;
attribute float aOrder;
attribute float aSeam;
varying vec3 vRest;
varying vec2 vFabric;
varying float vSeam;
vec3 rotateAxis(vec3 v, vec3 k, float a) {
  float c = cos(a);
  return v * c + cross(k, v) * sin(a) + k * dot(k, v) * (1.0 - c);
}
`;

/**
 * Part of VERTEX_UNSEW. Before the pattern, the cutting (uCut 1 = nested on the cloth as cut, 0 = laid out as the
 * pattern): each piece in turn (aMarker.w, left to right on the cloth) lifts straight up off the cloth, then travels to
 * its place in the layout, turning the right way up on the way if it was cut head to toe (aMarker.z). Pieces at
 * different heights turn without cutting through each other. vOnCloth hides the stitching until they leave the cloth.
 */
const VERTEX_CUT = /* glsl */ `
float ck = clamp((1.0 - uCut) * 2.2 - aMarker.w * 1.2, 0.0, 1.0);
float cLift = smoothstep(0.0, 0.25, ck) * (1.0 - smoothstep(0.75, 1.0, ck));
float cTravel = smoothstep(0.2, 1.0, ck);
float onCloth = 1.0 - cTravel;
vOnCloth = 1.0 - smoothstep(0.0, 0.3, ck);
if (ck < 1.0) {
  float cAngle = 3.14159265 * aMarker.z * (1.0 - smoothstep(0.25, 0.8, ck));
  mat2 cTurn = mat2(cos(cAngle), sin(cAngle), -sin(cAngle), cos(cAngle));
  vec3 cOffset = unsewPosition - uCentreNow;
  cOffset.xy = cTurn * cOffset.xy;
  vec3 cCentre = mix(uCentreNow, vec3(aMarker.xy, 0.0), onCloth);
  cCentre.z += cLift * (0.06 + 0.1 * aMarker.w);
  unsewPosition = cCentre + cOffset;
  objectNormal.xy = cTurn * objectNormal.xy;
}
vFillY = unsewPosition.y;
`;

/**
 * Replaces <beginnormal_vertex>. Each panel, in turn (aOrder): the seams open (it moves out along aOut), it turns to
 * face the viewer and travels to its place in the layout, arcing forward so back panels clear the front ones, and its
 * shape relaxes from curved to flat.
 */
export const VERTEX_UNSEW = /* glsl */ `
float uk = clamp(uUnsew * 1.5 - aOrder * 0.5, 0.0, 1.0);
float uOpen = smoothstep(0.0, 0.3, uk);
float uTravel = smoothstep(0.12, 0.82, uk);
float uFlatten = smoothstep(0.4, 1.0, uk);
float uAngle = aTurn.w * smoothstep(0.1, 0.75, uk);
vec3 uCentreNow = mix(aCentre + aOut * 0.09 * uOpen, aFlatCentre, uTravel);
uCentreNow.z += sin(3.14159265 * uTravel) * (0.16 + 0.3 * max(0.0, -aOut.z));
vec3 uCurved = uCentreNow + rotateAxis(position - aCentre, aTurn.xyz, uAngle);
vec3 uFlatPos = uCentreNow + (aFlat - aFlatCentre);
vec3 unsewPosition = mix(uCurved, uFlatPos, uFlatten);
vec3 objectNormal = normalize(mix(rotateAxis(normal, aTurn.xyz, uAngle), vec3(0.0, 0.0, 1.0), uFlatten));
vRest = position;
vFabric = uv;
vSeam = aSeam;
${VERTEX_CUT}`;

export const FRAGMENT_HEADER = /* glsl */ `
uniform float uTime;
uniform vec3 uOrigin;
uniform float uRadius;
uniform float uSign;
uniform vec3 uEdge;
uniform float uFillLine;
varying float vFillY;
varying float vOnCloth;
varying vec3 vRest;
varying vec2 vFabric;
varying float vSeam;
${NOISE}
// Bump mapping from a height value (Mikkelsen), in view space. strength × height-slope-per-metre ≈ tilt.
vec3 unsewBump(vec3 n, float h, float strength) {
  vec3 pos = -vViewPosition;
  vec3 dpx = dFdx(pos);
  vec3 dpy = dFdy(pos);
  vec3 r1 = cross(dpy, n);
  vec3 r2 = cross(n, dpx);
  float det = dot(dpx, r1);
  vec2 dh = vec2(dFdx(h), dFdy(h)) * strength;
  vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
  return normalize(abs(det) * n - grad);
}
`;

/**
 * After <clipping_planes_fragment>. The dye front: a ragged sphere growing from uOrigin, measured on the sewn garment
 * so it spreads across seams even when the pieces are laid flat. The incoming material (uSign = 1) shows inside it,
 * the outgoing one (uSign = -1) outside it; uSign = 0 means no transition.
 */
export const FRAGMENT_DYE = /* glsl */ `
if (vFillY + snoise(vec3(vFabric * 14.0, 0.0)) * 0.02 < uFillLine) discard;
float dyeD = distance(vRest, uOrigin) + snoise(vRest * 11.0) * 0.04 + snoise(vRest * 37.0) * 0.012;
if (uSign > 0.5 && dyeD > uRadius) discard;
if (uSign < -0.5 && dyeD < uRadius) discard;
`;

/** After the material's colour snippet: seams, topstitching, and the damp edge ahead of the dye. */
export const FRAGMENT_SEAMS = /* glsl */ `
float seamShade = mix(smoothstep(0.0, 0.0045, vSeam), 1.0, vOnCloth);
diffuseColor.rgb *= mix(0.55, 1.0, seamShade);
diffuseColor.a = mix(min(1.0, diffuseColor.a * 2.2), diffuseColor.a, smoothstep(0.0, 0.009, vSeam));
float stitchLine = 1.0 - smoothstep(0.0005, 0.0011, abs(vSeam - 0.0065));
float stitchDash = step(0.42, fract((vFabric.x + vFabric.y) / 0.0055));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.06, stitchLine * stitchDash * 0.75 * (1.0 - vOnCloth));
if (uSign < -0.5) {
  float damp = 1.0 - smoothstep(0.0, 0.07, dyeD - uRadius);
  diffuseColor.rgb *= 1.0 - 0.45 * damp;
}
`;

/** After the material's emissive snippet: the glowing wet edge of the dye. */
export const FRAGMENT_EDGE = /* glsl */ `
if (uSign > 0.5) {
  float band = 1.0 - smoothstep(0.0, 0.05, uRadius - dyeD);
  totalEmissiveRadiance += uEdge * band * 1.8;
}
`;

/** Satin's soft drape ripples, running along the grain. */
const SATIN_NORMAL = /* glsl */ `
  float satinH = snoise(vec3(vFabric.x * 9.0, vFabric.y * 2.5, 0.0)) + 0.4 * snoise(vec3(vFabric.x * 23.0, vFabric.y * 6.0, 3.0));
  normal = unsewBump(normal, satinH, 0.004);
`;

export const SHADERS: Record<string, MaterialShader> = {
  'undyed-silk': {
    physical: {
      color: '#bfb4a1',
      roughness: 0.42,
      specularIntensity: 0.5,
      sheen: 0.3,
      sheenColor: '#fff8ec',
      sheenRoughness: 0.4,
      anisotropy: 0.55,
    },
    normal: SATIN_NORMAL,
  },
  'silk-satin': {
    physical: {
      color: '#0c4a3c',
      roughness: 0.42,
      specularIntensity: 0.6,
      sheen: 0.35,
      sheenColor: '#3f9c82',
      sheenRoughness: 0.4,
      anisotropy: 0.55,
    },
    normal: SATIN_NORMAL,
  },
  'crushed-velvet': {
    physical: { color: '#3a0616', roughness: 0.95, specularIntensity: 0.3, sheen: 1, sheenColor: '#b02a55', sheenRoughness: 0.5 },
    color: /* glsl */ `
      float velvetH = fbm(vRest * vec3(14.0, 6.0, 14.0));
      diffuseColor.rgb *= 0.75 + 0.5 * velvetH;
    `,
    normal: /* glsl */ `normal = unsewBump(normal, velvetH, 0.008);`,
  },
  organza: {
    physical: {
      color: '#f4c7cb',
      roughness: 0.32,
      sheen: 0.8,
      sheenColor: '#ffffff',
      sheenRoughness: 0.3,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    },
    color: /* glsl */ `
      float organzaMoire = sin((vFabric.x * 0.94 + vFabric.y * 0.34) * 700.0) * sin((vFabric.y * 0.94 - vFabric.x * 0.34) * 690.0);
      diffuseColor.a *= 0.88 + 0.12 * organzaMoire;
    `,
  },
  'liquid-chrome': {
    physical: { color: '#e6e7ec', metalness: 1, roughness: 0.07 },
    normal: /* glsl */ `
      float chromeH = fbm(vRest * vec3(4.0, 3.0, 4.0) + vec3(0.0, uTime * 0.12, uTime * 0.05));
      normal = unsewBump(normal, chromeH, 0.02);
    `,
    animated: true,
  },
  'holographic-foil': {
    physical: {
      color: '#6e7390',
      metalness: 0.9,
      roughness: 0.2,
      iridescence: 1,
      iridescenceIOR: 1.8,
      iridescenceThicknessMinimum: 250,
      iridescenceThicknessMaximum: 900,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
    },
    normal: /* glsl */ `normal = unsewBump(normal, fbm(vRest * 7.0), 0.006);`,
    emissive: /* glsl */ `
      float holoF = 1.0 - abs(dot(normal, normalize(vViewPosition)));
      float holoHue = holoF * 1.6 + vRest.y * 1.8 + uTime * 0.06;
      vec3 holoRainbow = 0.5 + 0.5 * cos(6.28318 * (holoHue + vec3(0.0, 0.33, 0.67)));
      totalEmissiveRadiance += holoRainbow * holoRainbow * (0.22 + 0.6 * holoF * holoF);
    `,
    animated: true,
  },
  'molten-lava': {
    physical: { color: '#1b0d09', roughness: 0.95, specularIntensity: 0.4, envMapIntensity: 0.35 },
    color: /* glsl */ `
      float lavaN = fbm(vRest * vec3(5.0, 3.5, 5.0) + vec3(0.0, uTime * 0.06, 0.0));
      float lavaCrack = 1.0 - smoothstep(0.0, 0.06, abs(lavaN));
      float lavaWarm = 1.0 - smoothstep(0.0, 0.2, abs(lavaN));
      diffuseColor.rgb = mix(vec3(0.018, 0.012, 0.01), vec3(0.3, 0.06, 0.015), lavaCrack);
    `,
    roughness: /* glsl */ `roughnessFactor = mix(0.95, 0.45, lavaCrack);`,
    normal: /* glsl */ `normal = unsewBump(normal, -lavaCrack * 0.6 + 0.3 * lavaN, 0.015);`,
    emissive: /* glsl */ `
      float lavaHeat = lavaCrack * (0.75 + 0.25 * sin(uTime * 2.0 + vRest.y * 9.0));
      totalEmissiveRadiance += mix(vec3(0.85, 0.1, 0.01), vec3(1.0, 0.55, 0.12), pow(lavaCrack, 3.0)) * lavaHeat * 1.5;
      totalEmissiveRadiance += vec3(0.25, 0.03, 0.0) * lavaWarm * (1.0 - lavaCrack);
    `,
    animated: true,
  },
};
