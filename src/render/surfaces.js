// What things are made of: one table of painterly surfaces (fur, cloth, iron, enamel, clay ...) for the lit shader.
//
// A surface is chosen by name in a material descriptor ({ surface: 'enamel' }). Static assets carry it as a uniform;
// creatures and people carry it per vertex (aRig.z, wildlifeRender.js), so ONE draw holds a felt coat, a brass bell
// and wet eyes. aRig.w holds the baked occlusion of the vertex (occlusion() below).
//
// Form and light make the material, not patterns: a surface answers the light in its own way (width of the shade,
// glow at the silhouette, shape of the highlight, what it mirrors). Patterns are broad and faint; nobody should see one.
//
//   soft           half-width of the edge of the shade (0 = as the material says): wide on hair, nap and skin
//   sub            light that bleeds through: a warm, saturated edge of the shade (skin, wax, leaves)
//   fuzz           light caught by hair and nap along the silhouette
//   spec, gloss    highlight strength and exponent: below 24 a soft sheen, above 60 a small painted shape with a clean edge
//   sky            how much of the sky the surface mirrors at grazing angles (a print on it stays readable)
//   metal          0..1: the painted reflections of polished metal take the place of plain shading
//   shine          0..1: light of its own (lamps, fire; a breath of it keeps eyes alive in the shade)
//   lens           light gathered on the far side of a clear body: glass, eyes
//   ring           the highlight runs around like the ring on combed hair, instead of a spot
//   pattern, size  tone (broad patches), dents (patches and a soft uneven relief), strands (long soft streaks along the height);
//                  size of a patch in metres
//   paint, relief  how strongly the pattern colours the surface / height of its relief in metres
import { Vector3, Vector4 } from 'three';

const PATTERNS = { none: 0, tone: 1, dents: 2, strands: 3 };

export const SURFACES = {
  plain: {},
  fur: { soft: 0.32, fuzz: 0.8, sub: 0.35, pattern: 'tone', size: 0.2, paint: 0.09 },
  velvet: { soft: 0.32, fuzz: 1, sub: 0.45 }, // short coats, muzzles, ears: no pattern, only light
  feather: { soft: 0.24, fuzz: 0.6, sub: 0.2, spec: 0.3, gloss: 7, pattern: 'tone', size: 0.14, paint: 0.1 },
  skin: { soft: 0.26, fuzz: 0.25, sub: 0.75, spec: 0.12, gloss: 14 },
  hair: { soft: 0.22, fuzz: 0.25, spec: 1.2, gloss: 20, ring: 1, pattern: 'strands', size: 0.045, paint: 0.12 },
  cloth: { soft: 0.24, fuzz: 0.45, sub: 0.15, pattern: 'tone', size: 0.22, paint: 0.07 },
  silk: { soft: 0.2, fuzz: 0.2, sub: 0.2, spec: 1.1, gloss: 9, sky: 0.12 },
  leather: { soft: 0.2, spec: 0.5, gloss: 14, sky: 0.12, sub: 0.1, pattern: 'tone', size: 0.09, paint: 0.12 },
  iron: { soft: 0.14, spec: 0.4, gloss: 20, metal: 0.6, pattern: 'dents', size: 0.07, paint: 0.08, relief: 0.0022 },
  brass: { soft: 0.14, spec: 1.3, gloss: 60, metal: 1, pattern: 'tone', size: 0.12, paint: 0.05 },
  enamel: { soft: 0.18, spec: 1.2, gloss: 150, sky: 0.4, sub: 0.08 },
  print: { soft: 0.18, spec: 0.12, gloss: 150, sky: 0.3, sub: 0.08 }, // a picture under the glaze: the highlight goes round it
  clay: { soft: 0.24, fuzz: 0.15, sub: 0.2, spec: 0.14, gloss: 9, pattern: 'tone', size: 0.13, paint: 0.1 },
  horn: { soft: 0.2, spec: 0.5, gloss: 26, sky: 0.12, sub: 0.45, pattern: 'tone', size: 0.08, paint: 0.05 },
  shell: { soft: 0.16, spec: 1, gloss: 70, sky: 0.25, sub: 0.25, pattern: 'tone', size: 0.08, paint: 0.09 },
  leaf: { soft: 0.26, spec: 0.35, gloss: 12, sub: 0.6, sky: 0.08, pattern: 'tone', size: 0.08, paint: 0.09 },
  wood: { soft: 0.2, spec: 0.14, gloss: 10, sub: 0.1, pattern: 'strands', size: 0.07, paint: 0.2, relief: 0.0012 },
  straw: { soft: 0.26, fuzz: 0.5, sub: 0.3, pattern: 'strands', size: 0.035, paint: 0.14, relief: 0.001 },
  rubber: { soft: 0.22, spec: 0.45, gloss: 9, sky: 0.12 },
  wet: { soft: 0.26, spec: 2, gloss: 160, sky: 0.3, lens: 0.3 }, // noses, tongues, dew
  eye: { soft: 0.4, sky: 0.16, lens: 0.5, shine: 0.12 }, // the painted highlight of the eye stays the only one
  stone: { soft: 0.18, pattern: 'dents', size: 0.13, paint: 0.13, relief: 0.005 },
  paint: { soft: 0.16, spec: 0.9, gloss: 70, sky: 0.3, pattern: 'tone', size: 0.6, paint: 0.05 }, // lacquered sheet metal, cars, doors
  plaster: { soft: 0.2, pattern: 'dents', size: 0.35, paint: 0.08, relief: 0.004 },
  paper: { soft: 0.3, sub: 0.7, fuzz: 0.1 }, // talismans, lanterns, kites
  glow: { shine: 1 }, // fire, lamps: shines by itself, day and night
  glass: { soft: 0.3, spec: 2, gloss: 140, sky: 0.7, lens: 1 },
};
export const SURFACE_NAMES = Object.keys(SURFACES);
if (SURFACE_NAMES.length > 32) throw new Error('surfaces: raise OM_SURFACES');

/** Number of a surface in the table; undefined is 0 (plain: exactly the lighting without a surface). */
export function surfaceId(name) {
  if (!name) return 0;
  const i = SURFACE_NAMES.indexOf(name);
  if (i < 0) throw new Error(`unknown surface "${name}" (known: ${SURFACE_NAMES.join(', ')})`);
  return i;
}

const table = [];
for (let i = 0; i < 32; i++) {
  const s = SURFACES[SURFACE_NAMES[i]] ?? {};
  table.push(
    new Vector4(s.spec ?? 0, s.gloss ?? 24, s.sky ?? 0, s.metal ?? -(s.shine ?? 0)),
    new Vector4(s.fuzz ?? 0, s.sub ?? 0, PATTERNS[s.pattern ?? 'none'], 1 / (s.size ?? 0.05)),
    new Vector4(s.paint ?? 0, s.relief ?? 0, s.ring ?? -(s.lens ?? 0), s.soft ?? 0),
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
uniform vec4 uOmSurfaces[96];
vec4 olSurfA; // spec, gloss, sky, metal (below 0: shine)
vec4 olSurfB; // fuzz, sub, pattern, 1 / size
vec4 olSurfC; // paint, relief, ring (below 0: lens), soft
vec3 olSlope = vec3(0.0); // gradient of the relief over the resting model
float olStrand = 0.0; // tone of the lock a hair belongs to, -0.5..0.5

/** Smooth value noise with its exact gradient: x = value 0..1, yzw = gradient. Costs one olNoise3(). */
vec4 olNoiseD(vec3 p) {
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  highp uvec3 A = uvec3(ivec3(i)) * OL_K;
  highp uvec3 B = A + OL_K;
  float a = olLat(A), b = olLat(uvec3(B.x, A.y, A.z)), c = olLat(uvec3(A.x, B.y, A.z)), d = olLat(uvec3(B.x, B.y, A.z));
  float e = olLat(uvec3(A.x, A.y, B.z)), g = olLat(uvec3(B.x, A.y, B.z)), h = olLat(uvec3(A.x, B.y, B.z)), k = olLat(B);
  float k1 = b - a, k2 = c - a, k3 = e - a, k4 = a - b - c + d, k5 = a - c - e + h, k6 = a - b - e + g, k7 = k - d - g + b - h + c + e - a;
  return vec4(a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z,
    du * vec3(k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z, k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x, k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y));
}

/** Albedo of the surface with its pattern (p in metres on the resting model); sets olSlope. At most two noises. */
vec3 olSurfacePaint(vec3 albedo, vec3 p) {
  int at = vOmSurface * 3;
  olSurfA = uOmSurfaces[at]; olSurfB = uOmSurfaces[at + 1]; olSurfC = uOmSurfaces[at + 2];
  int kind = int(olSurfB.z + 0.5);
  if (kind == 0) return albedo;
  // A pattern finer than the pixels would crawl: it fades before that, and is not computed any more.
  vec3 fw = fwidth(p);
  float k = 1.0 - smoothstep(0.2, 0.6, max(fw.x, max(fw.y, fw.z)) * olSurfB.w);
#ifdef OM_MOBILE
  k *= 1.0 - smoothstep(12.0, 18.0, vViewPosition.z);
#endif
  if (k <= 0.0) return albedo;
  // Tilted lattice: no patch lines up with the axes of the model.
  const mat3 tilt = mat3(0.76, 0.42, -0.5, -0.31, 0.90, 0.3, 0.57, -0.07, 0.82);
  vec3 q = p * olSurfB.w;
  float t;
  if (kind == 3) {
    vec4 s = olNoiseD(q * vec3(1.0, 0.11, 1.0));
    olStrand = (s.x - 0.5) * k;
    t = olStrand * 1.3 + (olNoiseD(tilt * q * 0.3).x - 0.5) * 0.9;
    olSlope = s.yzw * vec3(1.0, 0.11, 1.0) * (olSurfC.y * olSurfB.w * k);
  } else {
    vec4 s = olNoiseD(tilt * q);
    t = (s.x - 0.5) * 1.8;
    if (kind == 2) {
      t = t * 0.35 + (olNoiseD(tilt * q * 0.37 + 5.0).x - 0.5) * 1.5;
      olSlope = (s.yzw * tilt) * (olSurfC.y * olSurfB.w * k);
    }
  }
  float v = t * olSurfC.x * k;
  // Lights drift warm, darks towards the colour itself (deeper, not greyer).
  vec3 deep = albedo * albedo / max(max(albedo.r, max(albedo.g, albedo.b)), 0.05);
  return v > 0.0 ? albedo * (1.0 + v * vec3(1.1, 1.0, 0.8)) : mix(albedo, deep * 0.6, min(1.0, -v * 1.5));
}

/** Normal bent by olSlope. The gradient is exact and only the plane of the triangle comes from derivatives: no 2x2 blocks. */
vec3 olBend(vec3 n, vec3 viewPos, vec3 p, float k) {
  vec3 sx = dFdx(viewPos), sy = dFdy(viewPos), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dot(olSlope, dFdx(p)) * r1 + dot(olSlope, dFdy(p)) * r2);
  return normalize(abs(det) * n - g * k);
}

/** The painted sky a glossy surface mirrors: ground, a bright horizon, the zenith. */
vec3 olMirror(vec3 r) {
  vec3 c = mix(uSkyHorizon * 1.15, uSkyZenith, smoothstep(0.1, 0.8, r.y));
  return mix(uAmbientGround * 0.3, c, smoothstep(-0.25, 0.15, r.y));
}

/** Polished metal as a painter does it: three tones of its own colour, laid out by what it mirrors. */
vec3 olMetal(vec3 albedo, vec3 r, float sun) {
  float tone = mix(0.14 + 0.34 * smoothstep(-0.2, -0.95, r.y), mix(0.82, 0.46, smoothstep(0.1, 0.8, r.y)), smoothstep(-0.2, 0.16, r.y)) + sun * 0.4;
  float top = max(albedo.r, max(albedo.g, albedo.b)), grey = min(albedo.r, min(albedo.g, albedo.b)) / max(top, 0.01);
  vec3 deep = mix(albedo, albedo * albedo / max(top, 0.05), 0.75) * vec3(0.62, 0.5, 0.52), pale = mix(albedo, mix(vec3(1.0, 0.97, 0.88), vec3(0.84, 0.95, 1.12), grey), 0.42) * 1.15;
  return mix(mix(deep, albedo, smoothstep(0.1, 0.6, tone)), pale, smoothstep(0.62, 1.2, tone));
}
`;

/**
 * Where the shadow map is read: lifted off the skin where the light only grazes it. The soft edge of the shade reaches
 * past 90 degrees, and there a round body would throw the facets of its own back over it.
 */
export const SURFACE_SHADOW_AT = 'vOmWorld + olN * (olSurfC.w * 0.08 * (1.0 - smoothstep(0.05, 0.45, ndl)))';

/** Bends the normal, in place of the relief of olDetail(). */
export const SURFACE_BUMP = /* glsl */ `
if (olSlope != vec3(0.0)) {
  float olNear = 1.0 - smoothstep(8.0, 18.0, vViewPosition.z);
  if (olNear > 0.0) normal = olBend(normal, -vViewPosition, vOmLocal * OL_PATTERN_SCALE, olNear);
}
`;

/** Runs in the light block, after the rim: reads ndl, shadow, cloud, hemi, albedo, olN, olV, L. */
export const SURFACE_LIGHT = /* glsl */ `
{
  float olFace = clamp(dot(olN, olV), 0.0, 1.0), olGraze = 1.0 - olFace;
  float metal = max(olSurfA.w, 0.0), shine = max(-olSurfA.w, 0.0), lens = max(-olSurfC.z, 0.0);
  float crisp = smoothstep(24.0, 60.0, olSurfA.y) * step(0.001, olSurfA.x);
  // Occlusion: closes the ambient fully, the sun a little; bounced light keeps the crevice warm.
  float ao = mix(1.0, vOmAo, 0.95);
  vec3 aoTint = mix(albedo * 0.55 + vec3(0.1, 0.05, 0.05), vec3(1.0), ao);
  reflectedLight.indirectDiffuse *= ao * mix(vec3(1.0), aoTint, 0.5);
  reflectedLight.directDiffuse *= mix(1.0, ao, 0.45);
  // What a glossy coat mirrors it does not scatter: even white enamel leaves room for its highlight.
  reflectedLight.directDiffuse *= 1.0 - crisp * 0.14 - lens * 0.12;
  // Light that bleeds through the edge of the shade.
  if (olSurfB.y > 0.0) {
    float bleed = (1.0 - smoothstep(0.0, 0.5, abs(ndl + 0.04))) * mix(0.3, 1.0, shadow) * cloud;
    vec3 warm = albedo * mix(vec3(1.0), vec3(1.6, 0.6, 0.4), 0.6);
    reflectedLight.directDiffuse += uSunColor * warm * (bleed * olSurfB.y * 0.11 * ao);
  }
  // Nap and hair: a soft glow towards the silhouette, a little depth where one looks straight into it.
  if (olSurfB.x > 0.0) {
    float f = olGraze * olGraze * (0.35 + 0.65 * clamp(ndl * 0.7 + 0.4, 0.0, 1.0)) * mix(0.45, 1.0, olSunVis);
    reflectedLight.directDiffuse *= 1.0 - 0.1 * olSurfB.x * olFace;
    reflectedLight.directDiffuse += (uSunColor * 0.09 + uAmbientSky * 0.12) * (albedo * 0.85 + 0.1) * (f * olSurfB.x * ao);
  }
  vec3 olShine = vec3(0.0); // the toon shader has no specular sum: it goes on top of the diffuse one
  if (metal > 0.0) {
    vec3 r = reflect(-olV, olN), day = mix(vec3(olLuma(hemi)), hemi, 0.6);
    float sun = pow(clamp(dot(r, L), 0.0, 1.0), 3.0) * olSunVis;
    vec3 lit = (day * 0.95 + uSunColor * (0.75 * olSunVis * smoothstep(-0.5, 0.7, ndl))) * RECIPROCAL_PI * mix(0.35, 1.0, ao);
    reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, olMetal(albedo, r, sun) * lit, metal);
    reflectedLight.indirectDiffuse *= 1.0 - metal;
  }
  // Highlight: a soft sheen, or a small shape with a clean edge and a faint halo; combed hair wears it as a ring.
  if (olSurfA.x > 0.0) {
    // A painter puts the highlight high, on the shoulder of a form: the front, with its print or face, stays clean.
    vec3 H = normalize(L + olV + vec3(0.0, 0.2 * crisp, 0.0)), hue = mix(vec3(1.0), mix(sqrt(albedo), vec3(1.0), 0.15), 1.0 - crisp * (1.0 - metal));
    float nh = clamp(dot(olN, H), 0.0, 1.0), s;
    if (olSurfC.z > 0.0) {
      // Light along the strands: the ring follows the turn of the head, each lock lifts it a little.
      float th = dot(normalize(vec3(0.0, 1.0, 0.0) - olN * olN.y + vec3(1e-4)), H) - 0.1 + olStrand * 0.16;
      s = pow(max(0.0, 1.0 - th * th), olSurfA.y) * smoothstep(0.15, 0.7, nh) * 0.55;
    } else {
      float lobe = pow(nh, olSurfA.y);
      s = mix(lobe * 0.6, smoothstep(0.32, 0.55, lobe) + 0.12 * pow(nh, olSurfA.y * 0.12), crisp);
      s *= mix(1.0, 0.4 + 0.6 * smoothstep(0.05, 0.5, olN.y), crisp); // no long streak down an upright cup
    }
    olShine += uSunColor * hue * (s * olSurfA.x * 0.22 * olSunVis * smoothstep(-0.05, 0.15, ndl) * ao);
  }
  if (olSurfA.z > 0.0) {
    float k = olSurfA.z * (0.05 + 0.95 * olGraze * olGraze * olGraze) * mix(0.5, 1.0, olSunVis) * ao;
    reflectedLight.directDiffuse *= 1.0 - k;
    reflectedLight.indirectDiffuse *= 1.0 - k;
    olShine += olMirror(reflect(-olV, olN)) * k;
  }
  // A clear body gathers the light on the side away from the lamp.
  if (lens > 0.0) {
    float g = clamp(dot(olN, normalize(olV * (0.9 + dot(L, olV)) - L)), 0.0, 1.0);
    olShine += (uSunColor * mix(0.25, 1.0, olSunVis) + uAmbientSky * 0.5) * mix(albedo, sqrt(albedo), 0.35) * (lens * 0.16 * smoothstep(0.55, 1.0, g) * ao);
  }
  reflectedLight.directDiffuse += olShine;
  // Shines by itself: pale and hot in the middle, its own deep colour at the edge.
  if (shine > 0.0) {
    vec3 hot = mix(albedo * vec3(1.0, 0.72, 0.6), mix(albedo, vec3(1.0, 0.95, 0.82), 0.25) * 1.2, olFace * olFace);
    totalEmissiveRadiance += mix(albedo, hot, step(0.5, shine)) * shine;
    reflectedLight.directDiffuse *= 1.0 - 0.85 * shine;
    reflectedLight.indirectDiffuse *= 1.0 - 0.75 * shine;
  }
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
