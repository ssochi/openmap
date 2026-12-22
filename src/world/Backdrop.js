// Far backdrop: rings of mountain ranges outside the playable map, so the horizon is never empty.
//
// A map is a few hundred metres to a couple of kilometres wide; what sells a vista is what lies
// beyond it - several ranges, each one bluer and paler than the one in front (aerial perspective).
// Each layer is a coarse ring-shaped height field (a few thousand triangles) with its own
// two-tone lighting, cloud shadows and a per-layer haze, so layers separate cleanly even though
// the regular distance fog has long reached its maximum out there.
//
// Draw order (RENDER_ORDER.backdrop, after the terrain, before the sky): near to far, the ground
// ring first, and inside each layer the nearest rows first, so the depth test rejects what is
// hidden before it is shaded. Geometry beyond the far plane is clamped to one depth; there the
// strict depth test (LessDepth) lets the first fragment win, which is exactly the one that won
// under the old far-to-near order with LEQUAL.
import { BufferAttribute, BufferGeometry, Color, Group, LessDepth, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { Noise, clamp, lerp, smoothstep } from '../modeler/math.js';
import { benches, dome, lobes } from './relief.js';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';
import { RENDER_ORDER } from '../render/order.js';
import { defineBlock, isMobileTier, shaderKey } from '../render/tier.js';

export const BACKDROP_DEFAULTS = {
  layers: 3,
  distance: null, // [nearest, farthest] crest distance from the map centre (default: from the map size)
  height: null, // crest height of the nearest / farthest layer in metres above `level` (default: ~12 % / 10 % of its distance)
  depth: 0.55, // radial thickness of a range as a fraction of its distance step
  roughness: 0.4, // 0 = smooth downs, 1 = deeply cut, craggy massifs
  benches: 0.4, // shoulders and cliff bands (0 = smooth domes)
  mesa: 0.35, // share of the horizon that is flat-topped table land
  gaps: 0.35, // how much of the horizon drops to low passes (0 = continuous wall)
  arc: null, // [from, to] bearing in degrees clockwise from north; null = all around
  level: null, // base height (default: sea level, or the mean height of the map border)
  ranges: true, // false: only the ground
  ground: null, // flat land between the map border and the first range (default: only without a sea)
  snowLine: null, // snow above this height (default: none)
  forest: 0.5, // share of dark wooded patches on gentle slopes
  haze: [0.06, 0.4], // extra fade towards the horizon sky for the nearest / farthest layer
  colors: {}, // { grass, forest, rock, rockDark, snow } (default: from the map palette)
  segments: null, // points around a range (default 320; phones 208)
  rows: null, // rows of points across a range (default 26; phones 20)
  seed: 0,
};

// Seen from high above, a ring of hazed mountains stops being a horizon and becomes a pale collar with a
// jagged foot, and beyond the far plane its layers lose their depth order (shards). So each range sinks
// under the land / sea as the camera climbs past its crests (uSink), farther ranges later, and what is
// left from up there is open water or rolling ground running into the haze.
const VERT = /* glsl */ `
${SCENE_GLSL}
uniform vec4 uSink; // camera height where the range starts to sink, where it is gone, floor height, 1 = sinks
attribute vec3 color;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCloud;
void main() {
  vColor = color;
  vNormal = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float sink = smoothstep(uSink.x, uSink.y, cameraPosition.y) * uSink.w;
  wp.y = mix(wp.y, min(wp.y, uSink.z), sink);
  vWorld = wp.xyz;
  vCloud = omCloudShadow(wp.xyz); // cloud shadows are wider than the triangles
  gl_Position = projectionMatrix * viewMatrix * wp;
  // Never clipped by the far plane.
  if (gl_Position.w > 0.0) gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99995);
  if (sink >= 1.0) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); // gone: clip every triangle
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
uniform float uHaze, uMinFog;
uniform vec3 uFar; // ground ring: haze from this radius, to this radius, up to this amount
uniform vec3 uMist; // ranges: full mist at this height, gone at this height, amount
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vCloud;
void main() {
  vec3 n = normalize(vNormal);
  vec3 dir = normalize(vWorld - cameraPosition);
  // Two-tone light with a soft terminator: big readable lit and shaded faces.
  float key = smoothstep(-0.02, 0.3, dot(n, uSunDir)) * vCloud;
  vec3 hemi = mix(uAmbientGround, uAmbientSky, n.y * 0.5 + 0.5);
  float tl = max(dot(uShadowTint, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
  vec3 shade = mix(vec3(1.0), min(uShadowTint / tl, vec3(2.2)), 0.6 * (1.0 - key));
  vec3 c = vColor * 0.3183 * (hemi * shade * 0.85 + uSunColor * key);
  // Regular atmosphere first, then the extra per-layer fade into the horizon sky.
  float fogA = min(max(omFogAmount(vWorld, cameraPosition), uFogParams.w * uMinFog), 0.95);
  // The land around the map melts into the haze before the ranges stand on it, from any camera height.
  fogA = max(fogA, uFar.z * smoothstep(uFar.x, uFar.y, length(vWorld.xz)));
  // Mist lies at the feet of the ranges: they grow out of it instead of cutting the ground with a hard edge.
  // In the mist every range has the colour of the hazed ground, whatever its own fade.
  float mist = uMist.z * smoothstep(uMist.y, uMist.x, vWorld.y);
  fogA = max(fogA, mist);
  vec3 f = mix(sqrt(max(c, vec3(0.0))), sqrt(omFogColor(dir)), fogA);
  float s = max(dot(dir, uSunDir), 0.0);
  vec3 sky = mix(uSkyHorizon, uFogSunColor, s * s * s * 0.5);
  vec3 g = mix(f, sqrt(sky), uHaze * (1.0 - mist));
  gl_FragColor = vec4(omGrade(g * g), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += omDither(gl_FragCoord.xy);
}`;

/** Shader tier / flags (tier.js) for the backdrop program. */
function withTier(shader) {
  const defines = defineBlock();
  shader.vertexShader = defines + shader.vertexShader;
  shader.fragmentShader = defines + shader.fragmentShader;
}
const backdropKey = () => `om-backdrop|${shaderKey()}`;

const lin = (hex) => new Color(hex);

/** Radii between which the ground / sea around a map of this size fades into the haze (Water.js uses it too). */
export function hazeRadius(size, near = Math.max(size * 0.95, 900)) {
  const corner = size * 0.72;
  return [size * 0.6, corner + (near - corner) * 0.4];
}

/** Height of a range's foot: land lower than a few metres dips under the sea / ground on a smooth slope. */
const foot = (h) => h - 6 * (1 - smoothstep(0, 10, h));

/** Height field of one range; returns metres above `level` at (x, z). */
function rangeHeight(nz, o, layer, x, z) {
  const r = Math.hypot(x, z);
  const s = (r - layer.inner) / (layer.outer - layer.inner);
  if (s <= 0 || s >= 1) return 0;
  // Radial envelope: convex rise from the foot to the crest at ~70 %, short drop behind it.
  const env = dome(s / 0.7, 0.45) * (1 - 0.75 * smoothstep(0.72, 1, s));
  // Along the horizon: massifs and passes, on a circle so the ring closes seamlessly.
  const cx = x / r, cz = z / r;
  const f = layer.freq;
  const along = nz.fbm(cx * f + layer.k * 11.3, cz * f - layer.k * 7.1, layer.k * 3.7, { octaves: 3 });
  let mass = clamp(0.62 + along * 1.5, 0, 1.25);
  mass = lerp(mass, mass * smoothstep(0.12, 0.6, mass), o.gaps * 1.6);
  if (o.arc) {
    const bearing = (Math.atan2(cx, -cz) * 180 / Math.PI + 360) % 360;
    const from = ((o.arc[0] % 360) + 360) % 360, span = (((o.arc[1] - o.arc[0]) % 360) + 360) % 360 || 360;
    const d = (bearing - from + 360) % 360;
    mass *= smoothstep(0, 14, d) * (1 - smoothstep(span - 14, span, d));
  }
  if (mass <= 0) return 0;
  // Rounded lobes several times wider than they are high (see relief.js): broad, never spiky.
  const scale = Math.max(layer.height * 2.8, 420);
  const relief = lobes(nz, x / scale, z / scale, { round: 0.8 - 0.45 * o.roughness, gain: 0.2 + 0.25 * o.roughness, offset: layer.k * 5.1 });
  const cut = 0.32 + 0.4 * o.roughness;
  let m = env * mass * (1 - cut * (1 - relief)) / (1 - cut * 0.3);
  // Shoulders with cliff bands, and stretches of flat-topped table land.
  const wander = nz.fbm(x / (scale * 0.8), z / (scale * 0.8), layer.k * 9.9, { octaves: 2 }) * 0.08;
  m = Math.max(0, benches(m + wander, 4, o.benches) - wander * smoothstep(0.02, 0.2, m));
  if (o.mesa > 0) {
    const table = smoothstep(0.5 - o.mesa * 0.6, 0.62 - o.mesa * 0.6, nz.fbm(cx * f * 1.7 - layer.k * 4.2, cz * f * 1.7 + layer.k * 6.6, 40.5, { octaves: 2 }) + 0.5);
    const cap = lerp(2, 0.5, table);
    if (m > cap) m = cap + (m - cap) * 0.08;
  }
  return layer.height * 1.3 * m;
}

function ringGeometry(o, layer, heightFn, palette, nz, rows) {
  const seg = o.segments;
  const count = (seg + 1) * rows;
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const hs = new Float32Array(count);
  for (let j = 0; j < rows; j++) {
    // Rows from the outside in, so nearer rows are drawn over farther ones.
    for (let i = 0; i <= seg; i++) {
      const a = (i % seg) / seg * Math.PI * 2;
      const inner = layer.innerAt ? layer.innerAt(a) : layer.inner;
      // under: one more row inside the inner edge.
      const last = layer.under ? rows - 2 : rows - 1;
      const r = j > last ? inner * layer.under : lerp(layer.outer, inner, Math.pow(j / last, 1 / (layer.ease ?? 1)));
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const k = j * (seg + 1) + i;
      const h = heightFn(x, z);
      hs[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = o.level + (layer.flat ? h : foot(h)); pos[k * 3 + 2] = z;
    }
  }
  if (!layer.flat) {
    // No spikes: a point may not stand far above its surroundings one mountain-height away.
    // Broad domes, benches and cliffs pass unchanged; narrow cones are cut down to table tops.
    const H = layer.height, d = H;
    const di = Math.max(1, Math.round(d / ((Math.PI * 2 * (layer.inner + layer.outer) * 0.5) / seg)));
    const dj = Math.max(1, Math.round(d / ((layer.outer - layer.inner) / (rows - 1))));
    for (let pass = 0; pass < 3; pass++) {
      const src = hs.slice();
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i <= seg; i++) {
          const at = (jj, ii) => src[Math.min(rows - 1, Math.max(0, jj)) * (seg + 1) + (((ii % seg) + seg) % seg)];
          // Seen from the map the skyline runs along i: limit that direction on its own too,
          // or a ridge pointing at the viewer still reads as a spike.
          const across = (at(j, i - di) + at(j, i + di)) * 0.5;
          const around = (across + (at(j - dj, i) + at(j + dj, i)) * 0.5) * 0.5;
          const k = j * (seg + 1) + i;
          const limit = Math.min(around + H * 0.27, across + H * 0.3);
          if (src[k] > limit) hs[k] = limit + (src[k] - limit) * 0.15;
        }
      }
    }
    for (let k = 0; k < count; k++) pos[k * 3 + 1] = o.level + foot(hs[k]);
  }
  const index = [];
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // The seam column shares positions: copy normals across it.
  const nrm = geo.attributes.normal;
  for (let j = 0; j < rows; j++) {
    const a = j * (seg + 1), b = a + seg;
    const nx = nrm.getX(a) + nrm.getX(b), ny = nrm.getY(a) + nrm.getY(b), nzv = nrm.getZ(a) + nrm.getZ(b);
    const l = Math.hypot(nx, ny, nzv) || 1;
    nrm.setXYZ(a, nx / l, ny / l, nzv / l);
    nrm.setXYZ(b, nx / l, ny / l, nzv / l);
  }
  // Rows were built from the outside in; draw the triangles in exactly the reverse order (inner rows first,
  // front to back). With the strict depth test, ties resolve as before (see the header).
  const tris = index.length;
  const reversed = new Array(tris);
  for (let t = 0; t < tris; t += 3) {
    reversed[tris - 3 - t] = index[t];
    reversed[tris - 2 - t] = index[t + 1];
    reversed[tris - 1 - t] = index[t + 2];
  }
  geo.setIndex(reversed);
  const c = new Color();
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2], h = hs[k];
    const slope = Math.acos(clamp(nrm.getY(k), -1, 1)) * 180 / Math.PI;
    // The ground ring's points lie up to 150 m apart out there: only patches they can carry.
    const n1 = layer.flat ? nz.fbm(x / 1300, z / 1300, 21.5, { octaves: 2 }) : nz.fbm(x / 420, z / 420, 21.5, { octaves: 3 });
    const n2 = layer.flat ? 0 : nz.fbm(x / 130, z / 130, 4.5, { octaves: 2 });
    // Meadow, with dark wooded patches on the gentler, lower ground.
    c.copy(layer.flat ? palette.lawn : palette.grass);
    const wooded = smoothstep(-0.05, 0.05, n1 + n2 * 0.25 + (o.forest - 0.5) * 0.9)
      * (1 - smoothstep(24, 32, slope)) * (1 - smoothstep(layer.height * 0.55, layer.height * 0.8, h));
    c.lerp(palette.forest, wooded * (layer.flat ? 0.4 * smoothstep(layer.inner, layer.inner * 1.7, Math.hypot(x, z)) : 0.9));
    // Rock on the steep faces.
    const rock = smoothstep(27, 35, slope + n2 * 8);
    c.lerp(n1 > 0 ? palette.rock : palette.rockDark, rock * (0.75 + 0.25 * Math.abs(n1)));
    if (o.snowLine != null) {
      const snow = smoothstep(o.snowLine - 20, o.snowLine + 40, o.level + h + n2 * 60) * (1 - smoothstep(48, 62, slope));
      c.lerp(palette.snow, snow);
    }
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new BufferAttribute(col, 3));
  return geo;
}

/**
 * Build the backdrop group.
 *   createBackdrop({ size, level, hasSea, palette, edgeHeight(x, z) }, options)   (options: BACKDROP_DEFAULTS)
 */
export function createBackdrop({ size = 512, level = 0, hasSea = false, palette = {}, edgeHeight = null } = {}, options = {}) {
  const o = { ...BACKDROP_DEFAULTS, ...options };
  o.segments ??= isMobileTier() ? 208 : 320;
  o.rows ??= isMobileTier() ? 20 : 26;
  o.level = options.level ?? level;
  const near = o.distance?.[0] ?? Math.max(size * 0.95, 900);
  const far = o.distance?.[1] ?? near * 3.6;
  const n = Math.max(1, Math.round(o.layers));
  const heights = o.height ?? [near * 0.12, far * 0.1];
  const nz = new Noise(`backdrop:${o.seed}`);
  const colors = {
    grass: lin(o.colors.grass ?? palette.grassB ?? '#6aa040'),
    // The map's own lawn, blade tips included (terrainMaterial.js omLawnColor), so the border does not show.
    lawn: lin(o.colors.grass ?? palette.grassB ?? '#6aa040').lerp(lin(o.colors.grass ?? palette.grassA ?? palette.grassB ?? '#6aa040'), 0.5).lerp(lin(palette.grassTip ?? '#c9e27c'), 0.18),
    forest: lin(o.colors.forest ?? '#2f6b3c'),
    rock: lin(o.colors.rock ?? palette.rockA ?? '#a39d8e'),
    rockDark: lin(o.colors.rockDark ?? palette.rockB ?? '#7d786c'),
    snow: lin(o.colors.snow ?? palette.snow ?? '#f3f7fb'),
  };
  const group = new Group();
  group.name = 'backdrop';
  // Near to far: the ground ring (rank 0), then range 0 (nearest) .. range n - 1, all below the sky.
  const order = (rank) => RENDER_ORDER.backdrop + rank / (n + 1);
  const add = (geo, haze, rank, name, minFog = 0.9, sink = null, farHaze = new Vector3(1e6, 2e6, 0), mist = new Vector3(0, 1, 0)) => {
    const material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...sceneUniforms, uHaze: { value: haze }, uMinFog: { value: minFog }, uSink: { value: sink || new Vector4(1e6, 2e6, 0, 0) }, uFar: { value: farHaze }, uMist: { value: mist } },
      fog: false,
      depthFunc: LessDepth,
    });
    material.onBeforeCompile = withTier;
    material.customProgramCacheKey = backdropKey;
    const mesh = new Mesh(geo, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order(rank);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    group.add(mesh);
  };
  const layers = [];
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : i / (n - 1);
    // Layers bunch up towards the map: geometric spacing.
    const crest = near * Math.pow(far / near, t);
    const step = n === 1 ? crest * 0.6 : crest * (Math.pow(far / near, 1 / (n - 1)) - 1 + 0.35);
    // A range never reaches into the map itself (its corners lie at size * 0.71).
    const depth = Math.min(Math.max(crest * 0.3, step * o.depth), Math.max(crest - size * 0.74, crest * 0.15));
    layers.push({
      k: i + 1,
      inner: crest - depth,
      outer: crest + depth * 0.42,
      depth,
      height: lerp(heights[0], heights[1], t),
      freq: 2.6 + i * 1.3,
      haze: lerp(o.haze[0], o.haze[1], t),
    });
  }
  // Built far to near (children keep that order); drawn near to far through renderOrder.
  for (let i = n - 1; i >= 0 && o.ranges; i--) {
    const layer = layers[i];
    const geo = ringGeometry(o, layer, (x, z) => rangeHeight(nz, o, layer, x, z), colors, nz, o.rows);
    // Crests reach about 1.4 x layer.height; the floor lies below the rolling ground ring.
    const sink = new Vector4(o.level + layer.height * 1.2, o.level + layer.height * 1.65 + 20, o.level - 45, 1);
    add(geo, layer.haze, i + 1, `backdrop-range-${i}`, lerp(1.02, 1.22, n === 1 ? 0 : i / (n - 1)), sink, undefined,
      new Vector3(o.level - 2, o.level + Math.min(90, layer.height * 0.55), 0.95));
  }
  if (o.ground ?? !hasSea) {
    // Rolling land from the map border (matching its heights) out past the first range.
    const half = size * 0.5;
    const innerAt = (a) => half / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
    const outer = layers[n - 1].outer;
    const flat = { innerAt, inner: half, outer, height: 1e4, flat: true };
    const segments = isMobileTier() ? 96 : 160;
    const heightFn = (x, z) => {
      const r = Math.hypot(x, z);
      const a = Math.atan2(x, -z);
      const r0 = innerAt(a);
      const t = clamp((r - r0) / (outer - r0));
      // The ring's points are far apart: keep it under the lowest border height next to each of them, and let its
      // first row run on beneath the map, or slivers of sky show between the two.
      let border = 0;
      if (edgeHeight) {
        const step = 0.7 * Math.PI * 2 / segments, lim = half * 0.999;
        const at = (b) => { const q = innerAt(b); return edgeHeight(clamp(Math.sin(b) * q, -lim, lim), clamp(-Math.cos(b) * q, -lim, lim)); };
        border = Math.min(at(a), at(a - step), at(a + step), at(a - step * 0.5), at(a + step * 0.5)) - o.level - 0.3;
        if (r < r0 * 0.999) border -= 12;
      }
      const roll = nz.fbm(x / 600, z / 600, 31.7, { octaves: 3 }) * 30 * smoothstep(0, 0.12, t);
      return border * (1 - smoothstep(0, 0.16, t)) + roll;
    };
    const rows = 29;
    // Rows bunch up near the map border, where the land is seen from close by.
    const geo = ringGeometry({ ...o, segments }, { ...flat, ease: 2.6, under: 0.97 }, heightFn, colors, nz, rows);
    const reach = hazeRadius(size, near);
    add(geo, 0, 0, 'backdrop-ground', 0, null, new Vector3(reach[0], o.ranges ? Math.max(reach[0] * 1.25, Math.min(reach[1] * 1.35, layers[0].inner * 1.05)) : reach[1] * 1.35, 0.95));
  }
  group.userData.layers = layers;
  return group;
}

export function disposeBackdrop(group) {
  for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); }
}
