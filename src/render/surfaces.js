// What things are made of: one table of painterly surfaces (fur, cloth, iron, enamel, clay ...) for the lit shader.
//
// A surface is chosen by name in a material descriptor ({ surface: 'enamel' }). Static assets carry it as a uniform;
// creatures and people carry it per vertex (aRig.z, wildlifeRender.js), so ONE draw holds a felt coat, a brass bell
// and wet eyes. aRig.w holds the baked occlusion of the vertex (occlusion() below).
//
//   spec, gloss    highlight strength and exponent (a crisp painted shape, not a blur)
//   sky            how much of the sky the surface mirrors, more at grazing angles
//   metal          0..1: highlight and mirror take the colour of the surface, its flat colour steps back
//                  (below 0: how strongly it shines by itself)
//   fuzz           light caught by hair and nap along the silhouette
//   sub            light that bleeds through: a warm, wide terminator (skin, wax, leaves)
//   pattern, size  procedural pattern and the size of its feature in metres
//   paint, relief  how strongly the pattern colours the surface / bends its normal (metres of height)
//   soft           half-width of the edge of the shade (0 = as the material says): wide on hair and nap
//   hair           highlight that runs around like the ring on combed hair, instead of a spot
import { Vector3, Vector4 } from 'three';

const PATTERNS = { none: 0, fur: 1, weave: 2, clay: 3, metal: 4, glaze: 5, feather: 6, grain: 7, straw: 8, hair: 9, skin: 10 };

export const SURFACES = {
  plain: {},
  fur: { soft: 0.24, fuzz: 0.85, sub: 0.25, pattern: 'fur', size: 0.03, paint: 0.34, relief: 0.004 },
  feather: { soft: 0.18, fuzz: 0.5, sub: 0.15, spec: 0.12, gloss: 14, pattern: 'feather', size: 0.055, paint: 0.24, relief: 0.004 },
  skin: { soft: 0.14, sub: 0.6, spec: 0.1, gloss: 18, pattern: 'skin', size: 0.05, paint: 0.1 },
  hair: { soft: 0.16, fuzz: 0.2, spec: 0.75, gloss: 26, hair: 1, pattern: 'hair', size: 0.012, paint: 0.26, relief: 0.0014 },
  cloth: { soft: 0.16, fuzz: 0.4, pattern: 'weave', size: 0.011, paint: 0.16, relief: 0.0007 },
  silk: { fuzz: 0.25, spec: 0.35, gloss: 9, sky: 0.1, pattern: 'weave', size: 0.006, paint: 0.06 },
  leather: { spec: 0.4, gloss: 16, sky: 0.06, pattern: 'clay', size: 0.016, paint: 0.16, relief: 0.0008 },
  iron: { spec: 0.9, gloss: 22, sky: 0.45, metal: 0.55, pattern: 'metal', size: 0.05, paint: 0.24, relief: 0.0022 },
  brass: { spec: 1.6, gloss: 40, sky: 0.7, metal: 0.9, pattern: 'metal', size: 0.07, paint: 0.12, relief: 0.0008 },
  enamel: { spec: 1.7, gloss: 90, sky: 0.42, pattern: 'glaze', size: 0.09, paint: 0.05, relief: 0.0006 },
  clay: { soft: 0.14, fuzz: 0.12, pattern: 'clay', size: 0.03, paint: 0.26, relief: 0.0022 },
  horn: { spec: 0.6, gloss: 28, sky: 0.12, sub: 0.25, pattern: 'grain', size: 0.016, paint: 0.2, relief: 0.0008 },
  shell: { spec: 1.0, gloss: 46, sky: 0.22, sub: 0.15, pattern: 'clay', size: 0.04, paint: 0.16, relief: 0.0012 },
  leaf: { soft: 0.2, spec: 0.35, gloss: 14, sub: 0.7, pattern: 'grain', size: 0.02, paint: 0.16, relief: 0.0008 },
  wood: { soft: 0.12, spec: 0.12, gloss: 14, pattern: 'grain', size: 0.026, paint: 0.3, relief: 0.0016 },
  straw: { soft: 0.2, fuzz: 0.35, spec: 0.2, gloss: 10, pattern: 'straw', size: 0.013, paint: 0.32, relief: 0.002 },
  rubber: { spec: 0.4, gloss: 12, sky: 0.08 },
  wet: { spec: 2.4, gloss: 160, sky: 0.3 }, // eyes, noses, tongues
  stone: { soft: 0.12, pattern: 'clay', size: 0.06, paint: 0.34, relief: 0.005 },
  paint: { spec: 0.7, gloss: 50, sky: 0.2, pattern: 'glaze', size: 0.3, paint: 0.05 }, // lacquered sheet metal, cars, doors
  plaster: { soft: 0.12, pattern: 'clay', size: 0.12, paint: 0.13, relief: 0.003 },
  glow: { metal: -1.1 }, // fire, lamps: shines by itself, day and night
  glass: { spec: 2.2, gloss: 140, sky: 0.85 },
};
export const SURFACE_NAMES = Object.keys(SURFACES);
if (SURFACE_NAMES.length > 24) throw new Error('surfaces: raise OM_SURFACES');

/** Number of a surface in the table; undefined is 0 (plain: exactly the lighting without a surface). */
export function surfaceId(name) {
  if (!name) return 0;
  const i = SURFACE_NAMES.indexOf(name);
  if (i < 0) throw new Error(`unknown surface "${name}" (known: ${SURFACE_NAMES.join(', ')})`);
  return i;
}

const table = [];
for (let i = 0; i < 24; i++) {
  const s = SURFACES[SURFACE_NAMES[i]] ?? {};
  table.push(
    new Vector4(s.spec ?? 0, s.gloss ?? 24, s.sky ?? 0, s.metal ?? 0),
    new Vector4(s.fuzz ?? 0, s.sub ?? 0, PATTERNS[s.pattern ?? 'none'], 1 / (s.size ?? 0.05)),
    new Vector4(s.paint ?? 0, s.relief ?? 0, s.hair ?? 0, s.soft ?? 0),
  );
}
/** Shared by every material with surfaces. */
export const surfaceUniforms = { uOmSurfaces: { value: table } };

export const SURFACE_VERTEX_PARS = /* glsl */ `
flat varying int vOmSurface;
varying float vOmAo;
uniform float uOmSurface;
`;
/** Source of id and occlusion: per vertex for creatures, a uniform for everything else. */
export const surfaceVertex = (perVertex) => (perVertex ? 'vOmSurface = int(aRig.z + 0.5); vOmAo = aRig.w / 255.0;' : 'vOmSurface = int(uOmSurface + 0.5); vOmAo = 1.0;');

export const SURFACE_PARS = /* glsl */ `
flat varying int vOmSurface;
varying float vOmAo;
uniform vec4 uOmSurfaces[72];
vec4 olSurfA, olSurfB, olSurfC;

/** Pattern of a surface: x = tone -1..1, y = height 0..1. p in metres on the resting model, n its geometric normal. */
vec2 olPattern(int kind, vec3 p, vec3 n) {
  if (kind == 1) { // fur: clumps of strokes that hang down and to the back, each clump with its own tone
    vec3 q = vec3(p.x, p.y * 0.34 + p.z * 0.16, p.z * 0.75);
    float wob = olNoise3(p * 0.35);
    float clump = olNoise3(vec3(q.x, q.y, q.z) * 0.8 + wob * 1.6);
    float s = olNoise3(vec3(q.x * 2.4 + wob * 2.0, q.y * 1.5, q.z * 2.4));
    float h = smoothstep(0.2, 0.8, s) * 0.6 + clump * 0.4;
    return vec2((h - 0.5) * 1.5 + (wob - 0.5) * 0.5, h);
  }
  if (kind == 2) { // weave: over and under, with slubs
    vec3 a = abs(n);
    vec2 u = a.y > max(a.x, a.z) ? p.xz : a.x > a.z ? p.zy : p.xy;
    vec2 c = u * 3.14159;
    float w = sin(c.x) * sin(c.y) * 0.5 + 0.5, slub = olNoise3(vec3(u.x * 0.12, u.y * 1.0, 3.0)), wear = olNoise3(p * 0.09);
    return vec2((w - 0.5) * 0.7 + (slub - 0.5) * 0.6 + (wear - 0.5) * 1.1, w);
  }
  if (kind == 3) { // clay, plaster, stone, leather: soft dents, a few pits
    float a = olNoise3(p * 0.45), b = olNoise3(p * 1.3 + 9.0), pit = smoothstep(0.78, 0.9, olNoise3(p * 2.1 + 31.0));
    return vec2((a - 0.5) * 1.3 + (b - 0.5) * 0.7 - pit * 0.8, a * 0.6 + b * 0.4 - pit * 0.5);
  }
  if (kind == 4) { // metal: hammered facets and worn, darker patches
    float d = olNoise3(p * 0.9), wear = olNoise3(p * 0.3 + 5.0), scratch = olNoise3(vec3(p.x * 1.1 + p.z, p.y * 9.0, 4.0));
    return vec2((wear - 0.5) * 1.5 + (scratch - 0.5) * 0.5, d);
  }
  if (kind == 5) { float a = olNoise3(p); return vec2((a - 0.5) * 2.0, a); } // glaze: barely uneven
  if (kind == 6) { // feathers: rows of overlapping scales, lighter at their lower edge
    float ang = atan(p.x, p.z), rad = max(length(p.xz), 1.0), v = p.y * 1.15, row = floor(v);
    float across = max(3.0, floor(rad * 4.2)), u = ang / 6.28318 * across + 0.5 * mod(row, 2.0);
    vec2 f = vec2(fract(u) - 0.5, fract(v));
    float edge = f.y - 0.32 * (4.0 * f.x * f.x), tip = smoothstep(0.0, 0.16, edge);
    return vec2(tip * (1.0 - f.y) * 1.5 - 0.45 + (olNoise3(vec3(floor(u), row, 1.0) * 1.7) - 0.5) * 0.6, tip * (1.0 - f.y));
  }
  if (kind == 7) { // grain along the height: wood, horn, leaf ribs
    float w = olNoise3(p * vec3(0.5, 0.08, 0.5)) * 3.0, g = olNoise3(vec3(p.x * 1.6 + w, p.y * 0.14, p.z * 1.6 - w));
    return vec2((g - 0.5) * 1.6 + (w / 3.0 - 0.5) * 0.7, g);
  }
  if (kind == 8) { // straw: long loose stalks
    float g = olNoise3(vec3(p.x * 1.6, p.y * 0.18, p.z * 1.6)), k = olNoise3(vec3(p.x * 0.4, p.y * 0.6, p.z * 0.4));
    return vec2((g - 0.5) * 1.7 + (k - 0.5) * 0.5, g);
  }
  if (kind == 9) { // combed hair: fine strands in locks
    float a = atan(p.x, p.z), r = max(length(p.xz), 0.5), lock = olNoise3(vec3(a * r * 0.32, p.y * 0.05, 2.0)), s = olNoise3(vec3(a * r * 1.5, p.y * 0.07, 7.0));
    return vec2((lock - 0.5) * 1.4 + (s - 0.5) * 0.9, s);
  }
  float a = olNoise3(p * 0.6); // skin: uneven warmth
  return vec2((a - 0.5) * 2.0, 0.0);
}

/** Albedo of the surface with its pattern; sets olRelief. */
vec3 olSurfacePaint(vec3 albedo, vec3 p, vec3 n) {
  int at = vOmSurface * 3;
  olSurfA = uOmSurfaces[at]; olSurfB = uOmSurfaces[at + 1]; olSurfC = uOmSurfaces[at + 2];
  int kind = int(olSurfB.z + 0.5);
  if (kind == 0) return albedo;
  // A pattern finer than the pixels would crawl: it fades before that, and is not computed any more.
  vec3 fw = fwidth(p);
  float px = max(fw.x, max(fw.y, fw.z)) * olSurfB.w, k = 1.0 - smoothstep(0.3, 0.9, px);
  if (k <= 0.0) return albedo;
  vec2 t = olPattern(kind, p * olSurfB.w, n);
  olRelief = t.y * olSurfC.y * k;
  float v = t.x * olSurfC.x * k;
  // Lights drift warm, darks towards the colour itself (deeper, not greyer).
  vec3 deep = albedo * mix(vec3(1.0), albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 0.05), 0.55);
  return v > 0.0 ? albedo * (1.0 + v) + vec3(0.03, 0.02, 0.0) * v : mix(albedo, deep * 0.62, min(1.0, -v * 1.5));
}

/** The painted sky a shiny surface mirrors: ground, a bright horizon, the zenith. */
vec3 olMirror(vec3 r) {
  float up = r.y;
  vec3 c = mix(uSkyHorizon, uSkyZenith, smoothstep(0.05, 0.75, up));
  c = mix(uAmbientGround * 0.32, c, smoothstep(-0.1, 0.06, up));
  return c + uSkyHorizon * (1.0 - smoothstep(0.0, 0.22, abs(up - 0.1))) * 0.35;
}
`;

/** Runs in the light block, after the rim: reads ndl, band, shadow, cloud, albedo, olN, olV, L. */
export const SURFACE_LIGHT = /* glsl */ `
{
  float olFace = clamp(dot(olN, olV), 0.0, 1.0), olGraze = pow(1.0 - olFace, 4.0);
  // Occlusion: closes the ambient fully, the sun a little; bounced light keeps the crevice warm.
  float ao = mix(1.0, vOmAo, 0.95);
  vec3 aoTint = mix(albedo * 0.55 + vec3(0.1, 0.05, 0.05), vec3(1.0), ao);
  reflectedLight.indirectDiffuse *= ao * mix(vec3(1.0), aoTint, 0.5);
  reflectedLight.directDiffuse *= mix(1.0, ao, 0.45);
  float metal = max(olSurfA.w, 0.0);
  if (olSurfA.w < 0.0) { totalEmissiveRadiance -= albedo * olSurfA.w; reflectedLight.directDiffuse *= 0.25; reflectedLight.indirectDiffuse *= 0.4; }
  reflectedLight.directDiffuse *= 1.0 - metal * 0.6;
  reflectedLight.indirectDiffuse *= 1.0 - metal * 0.55;
  // Light that bleeds through the edge of the shade.
  if (olSurfB.y > 0.0) {
    float bleed = (1.0 - smoothstep(0.0, 0.45, abs(ndl + 0.08))) * mix(0.35, 1.0, shadow) * cloud;
    vec3 warm = albedo * mix(vec3(1.0), vec3(1.5, 0.62, 0.45), 0.6);
    reflectedLight.directDiffuse += uSunColor * warm * (bleed * olSurfB.y * 0.09 * ao);
  }
  // Nap and hair at the silhouette.
  if (olSurfB.x > 0.0) {
    float f = pow(1.0 - olFace, 2.2) * (0.35 + 0.65 * clamp(ndl * 0.7 + 0.4, 0.0, 1.0)) * mix(0.45, 1.0, olSunVis);
    reflectedLight.directDiffuse += (uSunColor * 0.07 + uAmbientSky * 0.12) * (albedo * 0.8 + 0.12) * (f * olSurfB.x * ao);
  }
  vec3 olShine = vec3(0.0); // the toon shader has no specular sum: it goes on top of the diffuse one
  // Highlight: a crisp shape; combed hair wears it as a ring.
  if (olSurfA.x > 0.0) {
    vec3 H = normalize(L + olV);
    vec3 hue = mix(vec3(1.0), albedo * 1.6 + 0.1, max(metal, olSurfC.z * 0.75));
    float s;
    if (olSurfC.z > 0.5) {
      vec3 T = normalize(vec3(0.0, 1.0, 0.0) - olN * olN.y + vec3(1e-4));
      float th = dot(T, H) - 0.12 + (olRelief / max(olSurfC.y, 1e-5) - 0.5) * 0.1;
      s = pow(sqrt(max(0.0, 1.0 - th * th)), olSurfA.y * 4.0) * smoothstep(0.0, 0.5, dot(olN, H));
      s = smoothstep(0.35, 0.75, s) * 0.4;
    } else {
      s = pow(clamp(dot(olN, H), 0.0, 1.0), olSurfA.y);
      s = smoothstep(0.3, 0.62, s) * 0.75 + s * 0.25;
    }
    olShine += uSunColor * hue * (s * olSurfA.x * 0.2 * olSunVis * step(0.0, ndl) * ao);
  }
  if (olSurfA.z > 0.0) {
    vec3 mirror = olMirror(reflect(-olV, olN)) * mix(vec3(1.0), albedo * 1.7, metal);
    float k = olSurfA.z * mix(mix(0.12, 0.6, metal), 1.0, olGraze) * mix(0.55, 1.0, olSunVis) * ao;
    reflectedLight.directDiffuse *= 1.0 - k * 0.5;
    reflectedLight.indirectDiffuse *= 1.0 - k * 0.5;
    olShine += mirror * k;
  }
  reflectedLight.directDiffuse += olShine;
}
`;

// ------------------------------------------------------------------------------------- baked occlusion

const DIRS = Array.from({ length: 26 }, (_, i) => { // even over the sphere
  const y = 1 - (2 * (i + 0.5)) / 26, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
const _p = new Vector3();

/**
 * Ambient occlusion of a model at its vertices, 0 (closed in) .. 1 (open): the model is drawn into a coarse voxel
 * grid and every vertex looks around in it. A few ms for a creature; good for soft shade between parts, not for lines.
 *   position, normal, index   arrays (three numbers a vertex);   index null = every three vertices a triangle
 *   reach    how far a neighbour still darkens, in parts of the model's size
 *   ground   the model stands on y = 0: what is near it and looks down is shaded
 */
export function occlusion({ position, normal, index = null, count = position.length / 3 }, { reach = 0.22, cells = 40, ground = true, strength = 1 } = {}) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2];
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
  }
  const size = Math.max(x1 - x0, y1 - y0, z1 - z0, 1e-4), h = size / cells, nx = Math.ceil((x1 - x0) / h) + 3, ny = Math.ceil((y1 - y0) / h) + 3, nz = Math.ceil((z1 - z0) / h) + 3;
  const grid = new Uint8Array(nx * ny * nz), at = (x, y, z) => Math.floor((x - x0) / h + 1) + nx * (Math.floor((y - y0) / h + 1) + ny * Math.floor((z - z0) / h + 1));
  const tris = index ? index.length / 3 : count / 3, v = (k) => (index ? index[k] : k) * 3;
  for (let t = 0; t < tris; t++) {
    const a = v(t * 3), b = v(t * 3 + 1), c = v(t * 3 + 2), P = position;
    const e = Math.max(Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]), Math.hypot(P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2]));
    const n = Math.min(64, Math.max(1, Math.ceil(e / (h * 0.7))));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, w = j / n, q = 1 - u - w;
      grid[at(P[a] * q + P[b] * u + P[c] * w, P[a + 1] * q + P[b + 1] * u + P[c + 1] * w, P[a + 2] * q + P[b + 2] * u + P[c + 2] * w)] = 1;
    }
  }
  const out = new Float32Array(count), far = size * reach, steps = Math.max(3, Math.round(far / h)), floor = Math.min(y0, 0);
  for (let i = 0; i < count; i++) {
    const k = i * 3, Nx = normal[k], Ny = normal[k + 1], Nz = normal[k + 2];
    let open = 0, all = 0;
    for (const [dx, dy, dz] of DIRS) {
      const w = dx * Nx + dy * Ny + dz * Nz;
      if (w <= 0.15) continue;
      all += w;
      let light = 1;
      for (let s = 0; s < steps; s++) {
        // Start clear of the vertex's own skin.
        const d = h * (1.2 + s);
        _p.set(position[k] + Nx * h * 1.1 + dx * d, position[k + 1] + Ny * h * 1.1 + dy * d, position[k + 2] + Nz * h * 1.1 + dz * d);
        const seen = (d / far) ** 2;
        if (ground && _p.y < floor) { light = Math.min(1, 0.35 + seen); break; }
        if (_p.x < x0 || _p.x > x1 || _p.y < y0 || _p.y > y1 || _p.z < z0 || _p.z > z1) continue;
        if (grid[at(_p.x, _p.y, _p.z)]) { light = Math.min(1, seen); break; }
      }
      open += light * w;
    }
    out[i] = 1 - (1 - Math.min(1, (all ? open / all : 1) * 1.12)) * strength;
  }
  return out;
}
