// Far backdrop: rings of mountain ranges outside the playable map, so the horizon is never empty.
//
// A map is a few hundred metres to a couple of kilometres wide; what sells a vista is what lies
// beyond it - several ranges, each one bluer and paler than the one in front (aerial perspective).
// Each layer is a coarse ring-shaped height field (a few thousand triangles) with its own
// two-tone lighting, cloud shadows and a per-layer haze, so layers separate cleanly even though
// the regular distance fog has long reached its maximum out there.
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial } from 'three';
import { Noise, clamp, lerp, smoothstep } from '../modeler/math.js';
import { SCENE_GLSL, sceneUniforms } from '../render/scene.js';

export const BACKDROP_DEFAULTS = {
  layers: 3,
  distance: null, // [nearest, farthest] crest distance from the map centre (default: from the map size)
  height: [170, 620], // crest height of the nearest / farthest layer (m above `level`)
  depth: 0.55, // radial thickness of a range as a fraction of its distance step
  roughness: 0.6, // 0 = smooth downs, 1 = jagged alpine crests
  gaps: 0.35, // how much of the horizon drops to low passes (0 = continuous wall)
  arc: null, // [from, to] bearing in degrees clockwise from north; null = all around
  level: null, // base height (default: sea level, or the mean height of the map border)
  ground: null, // flat land between the map border and the first range (default: only without a sea)
  snowLine: null, // snow above this height (default: none)
  forest: 0.5, // share of dark wooded patches on gentle slopes
  haze: [0.06, 0.4], // extra fade towards the horizon sky for the nearest / farthest layer
  colors: {}, // { grass, forest, rock, rockDark, snow } (default: from the map palette)
  segments: 320,
  seed: 0,
};

const VERT = /* glsl */ `
attribute vec3 color;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vColor = color;
  vNormal = normal;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  // Never clipped by the far plane.
  if (gl_Position.w > 0.0) gl_Position.z = min(gl_Position.z, gl_Position.w * 0.99995);
}`;

const FRAG = /* glsl */ `
${SCENE_GLSL}
uniform float uHaze, uMinFog;
varying vec3 vColor;
varying vec3 vWorld;
varying vec3 vNormal;
void main() {
  vec3 n = normalize(vNormal);
  vec3 dir = normalize(vWorld - cameraPosition);
  // Two-tone light with a soft terminator: big readable lit and shaded faces.
  float key = smoothstep(-0.02, 0.3, dot(n, uSunDir)) * omCloudShadow(vWorld);
  vec3 hemi = mix(uAmbientGround, uAmbientSky, n.y * 0.5 + 0.5);
  float tl = max(dot(uShadowTint, vec3(0.2126, 0.7152, 0.0722)), 1e-3);
  vec3 shade = mix(vec3(1.0), min(uShadowTint / tl, vec3(2.2)), 0.6 * (1.0 - key));
  vec3 c = vColor * 0.3183 * (hemi * shade * 0.85 + uSunColor * key);
  // Regular atmosphere first, then the extra per-layer fade into the horizon sky.
  float fogA = min(max(omFogAmount(vWorld, cameraPosition), uFogParams.w * uMinFog), 0.95);
  vec3 f = mix(sqrt(max(c, vec3(0.0))), sqrt(omFogColor(dir)), fogA);
  c = f * f;
  float s = max(dot(dir, uSunDir), 0.0);
  vec3 sky = mix(uSkyHorizon, uFogSunColor, s * s * s * 0.5);
  vec3 g = mix(sqrt(max(c, vec3(0.0))), sqrt(sky), uHaze);
  gl_FragColor = vec4(g * g, 1.0);
  #include <colorspace_fragment>
}`;

const lin = (hex) => new Color(hex);

/** Height field of one range; returns metres above `level` at (x, z). */
function rangeHeight(nz, o, layer, x, z) {
  const r = Math.hypot(x, z);
  const s = (r - layer.inner) / (layer.outer - layer.inner);
  if (s <= 0 || s >= 1) return 0;
  // Radial envelope: long foot towards the viewer, crest at ~70 %, short drop behind it.
  const env = smoothstep(0, 0.7, s) * (1 - 0.75 * smoothstep(0.72, 1, s));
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
  // Ridgelines and gullies: rounded ridged noise, later octaves only near the crests.
  const scale = clamp(layer.height * 1.25, 240, layer.depth * 1.2);
  const crease = 0.07 - 0.06 * o.roughness;
  let amp = 1, freq = 1, sum = 0, norm = 0, prev = 1;
  for (let i = 0; i < 4; i++) {
    const n = nz.noise3((x / scale) * freq, (z / scale) * freq, layer.k * 5.1 + i * 3.3);
    const c = Math.max(0, 1 + crease - Math.sqrt(n * n + crease * crease));
    sum += amp * c * c * (i === 0 ? 1 : 0.3 + 0.7 * prev);
    norm += amp;
    prev = c * c;
    amp *= 0.36 + 0.26 * o.roughness;
    freq *= 2.1;
  }
  const ridge = sum / norm;
  const cut = 0.5 + 0.4 * o.roughness;
  return layer.height * env * mass * (1 - cut * (1 - ridge)) / (1 - cut * 0.25);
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
      const r = lerp(layer.outer, layer.innerAt ? layer.innerAt(a) : layer.inner, Math.pow(j / (rows - 1), 1 / (layer.ease ?? 1)));
      const x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const k = j * (seg + 1) + i;
      const h = heightFn(x, z);
      hs[k] = h;
      pos[k * 3] = x; pos[k * 3 + 1] = o.level + h - (h <= 0 && !layer.flat ? 6 : 0); pos[k * 3 + 2] = z;
    }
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
  const c = new Color();
  for (let k = 0; k < count; k++) {
    const x = pos[k * 3], z = pos[k * 3 + 2], h = hs[k];
    const slope = Math.acos(clamp(nrm.getY(k), -1, 1)) * 180 / Math.PI;
    const n1 = nz.fbm(x / 420, z / 420, 21.5, { octaves: 3 });
    const n2 = nz.fbm(x / 130, z / 130, 4.5, { octaves: 2 });
    // Meadow, with dark wooded patches on the gentler, lower ground.
    c.copy(palette.grass);
    const wooded = smoothstep(-0.05, 0.05, n1 + n2 * 0.25 + (o.forest - 0.5) * 0.9)
      * (1 - smoothstep(24, 32, slope)) * (1 - smoothstep(layer.height * 0.55, layer.height * 0.8, h));
    c.lerp(palette.forest, wooded * 0.9);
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
  o.level = options.level ?? level;
  const near = o.distance?.[0] ?? Math.max(size * 0.95, 900);
  const far = o.distance?.[1] ?? near * 3.6;
  const n = Math.max(1, Math.round(o.layers));
  const nz = new Noise(`backdrop:${o.seed}`);
  const colors = {
    grass: lin(o.colors.grass ?? palette.grassB ?? '#6aa040'),
    forest: lin(o.colors.forest ?? '#2f6b3c'),
    rock: lin(o.colors.rock ?? palette.rockA ?? '#a39d8e'),
    rockDark: lin(o.colors.rockDark ?? palette.rockB ?? '#7d786c'),
    snow: lin(o.colors.snow ?? palette.snow ?? '#f3f7fb'),
  };
  const group = new Group();
  group.name = 'backdrop';
  const add = (geo, haze, order, name, minFog = 0.9) => {
    const material = new ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { ...sceneUniforms, uHaze: { value: haze }, uMinFog: { value: minFog } },
      fog: false,
    });
    const mesh = new Mesh(geo, material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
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
      height: lerp(o.height[0], o.height[1], t),
      freq: 2.6 + i * 1.3,
      haze: lerp(o.haze[0], o.haze[1], t),
    });
  }
  // Far layers first: drawn back to front, the depth buffer sorts the rest.
  for (let i = n - 1; i >= 0; i--) {
    const layer = layers[i];
    const geo = ringGeometry(o, layer, (x, z) => rangeHeight(nz, o, layer, x, z), colors, nz, 26);
    add(geo, layer.haze, -900 - i, `backdrop-range-${i}`, lerp(0.92, 1.2, n === 1 ? 0 : i / (n - 1)));
  }
  if (o.ground ?? !hasSea) {
    // Rolling land from the map border (matching its heights) out past the first range.
    const half = size * 0.5;
    const innerAt = (a) => half / Math.max(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)));
    const outer = layers[n - 1].outer;
    const flat = { innerAt, outer, height: 1e4, flat: true };
    const heightFn = (x, z) => {
      const r = Math.hypot(x, z);
      const a = Math.atan2(x, -z);
      const r0 = innerAt(a);
      const t = clamp((r - r0) / (outer - r0));
      const border = edgeHeight ? edgeHeight((x / r) * r0 * 0.999, (z / r) * r0 * 0.999) - o.level : 0;
      const roll = nz.fbm(x / 600, z / 600, 31.7, { octaves: 3 }) * 30 * smoothstep(0, 0.12, t);
      return border * (1 - smoothstep(0, 0.16, t)) + roll;
    };
    const rows = 28;
    // Rows bunch up near the map border, where the land is seen from close by.
    const geo = ringGeometry({ ...o, segments: 128 }, { ...flat, ease: 2.6 }, heightFn, colors, nz, rows);
    add(geo, 0, -890, 'backdrop-ground', 0);
  }
  group.userData.layers = layers;
  return group;
}

export function disposeBackdrop(group) {
  for (const m of group.children) { m.geometry.dispose(); m.material.dispose(); }
}
