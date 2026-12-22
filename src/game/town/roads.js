// Everything paved in Yunjiao town: createRoads(ctx) is one draw for the asphalt with its markings, the concrete tea
// road, the slabs of the old lane, the square, the pavements, the basketball court and the yard of the hall.
//
// Every surface is a mesh draped on the terrain (one row of vertices per metre). What it looks like is worked out in the
// fragment shader from its own coordinates (metres across / along), so lines and joints stay sharp and nothing lies on
// top of anything: surfaces that overlap are told apart by a small pull towards the camera, PULL, that grows with the
// distance and also hides the coarser terrain of far detail levels.
// Lamps and shop windows leave pools of light at night: worked out once per vertex from the placed models.
//
//   pave(map)                               call from the map script after grading: clears grass and paints the ground below
//   map.layer((ctx) => createRoads(ctx))
import { BufferAttribute, BufferGeometry, Mesh, MeshToonMaterial, Sphere, Vector2, Vector3 } from 'three';
import { applyLighting } from '../../render/lighting.js';
import { RENDER_ORDER } from '../../render/order.js';
import { lampLight } from '../../world/settleLayer.js';
import { BUILDINGS, BUS_STOP, COURT, HALL, OLD_LANE, ROAD, ROAD_BRIDGE, SQUARE, TEA_ROAD } from '../data/places.js';
import { lampsOf, signPanels } from './buildings.js';

/** Kinds of surface, in the order in which they cover each other (later ones win). */
export const KIND = { apron: 0, walk: 1, yard: 2, square: 3, slabs: 4, concrete: 5, court: 6, asphalt: 7 };
const LIFT = 0.022, ROAD_HALF = 3, WALK = [3, 5.2]; // m over the terrain; half width; pavement from .. to beside the middle line
const WALK_RANGE = [-92, 134]; // x of the pavements along the main street
/** Where people cross the main street (x). */
export const ZEBRAS = [-31, 19, 112];

// ------------------------------------------------------------------ lines and meshes

/** Polyline with its corners rounded so little that it stays within `slack` metres of the original. Returns [x, z] points. */
export function rounded(line, slack = 0.6, reach = 9) {
  const out = [line[0].slice(0, 2)];
  for (let i = 1; i + 1 < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], [cx, cz] = line[i + 1], la = Math.hypot(ax - bx, az - bz), lc = Math.hypot(cx - bx, cz - bz);
    const ux = (ax - bx) / la, uz = (az - bz) / la, vx = (cx - bx) / lc, vz = (cz - bz) / lc, half = Math.sqrt(Math.max(1e-4, (1 + ux * vx + uz * vz) / 2));
    const q = Math.min(reach, la * 0.45, lc * 0.45, (2 * slack) / half), n = 8;
    for (let k = 0; k <= n; k++) { const t = k / n, a = (1 - t) ** 2, c = t * t; out.push([bx + ux * q * a + vx * q * c, bz + uz * q * a + vz * q * c]); }
  }
  out.push(line[line.length - 1].slice(0, 2));
  return out;
}

/** Points every `step` metres along a line: { x, z, nx, nz (to the right), s, r: radius of the bend, > 0 to the right }. */
export function walkLine(points, step = 1) {
  const seg = [], out = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) { const l = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); seg.push([total, l]); total += l; }
  const n = Math.max(1, Math.round(total / step));
  for (let i = 0, k = 0; i <= n; i++) {
    const s = (i / n) * total;
    while (k < seg.length - 1 && s > seg[k][0] + seg[k][1]) k++;
    const t = (s - seg[k][0]) / (seg[k][1] || 1), a = points[k], b = points[k + 1];
    out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, s });
  }
  out.forEach((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; p.nx = -(b.z - a.z) / l; p.nz = (b.x - a.x) / l; });
  out.forEach((p, i) => { const a = out[Math.max(0, i - 1)], b = out[Math.min(n, i + 1)], turn = a.nx * -b.nz + a.nz * b.nx; p.bend = turn / (2 * total / n); });
  out.forEach((p, i) => { const q = [out[Math.max(0, i - 1)], p, out[Math.min(n, i + 1)]].reduce((m, o) => (Math.abs(o.bend) > Math.abs(m.bend) ? o : m)); p.r = Math.abs(q.bend) > 0.01 ? -0.9 / q.bend : Infinity; });
  return out;
}

const roadBridgeY = (x, z) => {
  const b = ROAD_BRIDGE, c = Math.cos(b.rotation), s = Math.sin(b.rotation), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < b.w / 2 + 0.5 && Math.abs(lz) < b.length / 2 ? b.y : -Infinity;
};

/** Collects the surfaces: positions, surface coordinates and kinds. */
class Paving {
  constructor(heightAt) { this.heightAt = heightAt; this.p = []; this.surf = []; this.index = []; }

  vert(x, z, u, s, kind, half) {
    this.p.push(x, Math.max(this.heightAt(x, z), roadBridgeY(x, z)) + LIFT + kind * 0.0015, z);
    this.surf.push(u, s, kind, half);
    return this.p.length / 3 - 1;
  }

  /** Triangle that looks up, also where the inner edge of a hairpin folds over. */
  tri(a, b, c) {
    const { p } = this, up = (p[b * 3 + 2] - p[a * 3 + 2]) * (p[c * 3] - p[a * 3]) - (p[b * 3] - p[a * 3]) * (p[c * 3 + 2] - p[a * 3 + 2]);
    if (up > 1e-5) this.index.push(a, b, c); else if (up < -1e-5) this.index.push(a, c, b);
  }

  /** Band along a line from `from` to `to` metres right of it; keep(p) leaves out stretches. */
  band(line, from, to, kind, { step = 1, keep = null, half = (to - from) / 2 } = {}) {
    const pts = walkLine(line, step), n = Math.max(1, Math.round((to - from) / 1.05));
    let last = null;
    for (const p of pts) {
      if (keep && !keep(p)) { last = null; continue; }
      const row = Array.from({ length: n + 1 }, (_, i) => { const o = from + ((to - from) * i) / n, q = o * p.r > 0 && Math.abs(o) > Math.abs(p.r) ? p.r : o; return this.vert(p.x + p.nx * q, p.z + p.nz * q, kind === KIND.walk ? o : o - (from + to) / 2, p.s, kind, half); });
      if (last) for (let i = 0; i < n; i++) { this.tri(last[i], last[i + 1], row[i + 1]); this.tri(last[i], row[i + 1], row[i]); }
      last = row;
    }
  }

  /** Rectangle w x d round (x, z), turned like a model; hole: { x, z, radius } left open. */
  rect({ x, z, w, d, rotation = 0 }, kind, { step = 1, hole = null } = {}) {
    const nu = Math.max(1, Math.round(w / step)), nv = Math.max(1, Math.round(d / step)), c = Math.cos(rotation), s = Math.sin(rotation), rows = [];
    for (let j = 0; j <= nv; j++) rows.push(Array.from({ length: nu + 1 }, (_, i) => {
      const u = (i / nu - 0.5) * w, v = (j / nv - 0.5) * d;
      const px = x + u * c + v * s, pz = z - u * s + v * c;
      return hole && Math.hypot(px - hole.x, pz - hole.z) < hole.radius ? -1 : this.vert(px, pz, u, v, kind, w / 2);
    }));
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = rows[j][i], b = rows[j + 1][i], q = rows[j + 1][i + 1], e = rows[j][i + 1];
      if (a >= 0 && b >= 0 && q >= 0 && e >= 0) this.index.push(a, b, q, a, q, e);
    }
    if (!hole) return;
    // A round collar closes the gap between the rim and the cells left out (same picture, so the overlap does not show).
    const n = 48, ring = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [hole.radius, hole.radius + step * 1.5].map((r) => { const px = hole.x + Math.cos(a) * r, pz = hole.z + Math.sin(a) * r; return this.vert(px, pz, px - x, pz - z, kind, w / 2); }); });
    for (let i = 0; i < n; i++) { const [a, b] = ring[i], [e, q] = ring[i + 1]; this.index.push(a, e, q, a, q, b); }
  }
}

/** Yards round the houses and paths from their doors: { rects, paths } (also what pave() clears). */
function doorsteps() {
  const rects = [], paths = [];
  for (const b of BUILDINGS) {
    if (b.id === 'temple') continue;
    const c = Math.cos(b.rotation), s = Math.sin(b.rotation), front = b.rotation === 2 * Math.PI / 2 ? 2.6 : 1.8, o = (front - 0.6) / 2; // more in front than behind
    rects.push({ x: b.x + o * s, z: b.z + o * c, w: b.w + 1.2, d: b.d + front + 0.6, rotation: b.rotation });
    if (Math.abs(s) < 0.5) continue; // the houses along the lane: slabs to their doors
    const x = b.x + s * (b.d / 2 + 1.2), z = b.z + c * (b.d / 2 + 1.2);
    let best = null, least = Infinity;
    for (let i = 1; i < OLD_LANE.length; i++) for (let t = 0; t <= 1; t += 0.05) { const q = [OLD_LANE[i - 1][0] + (OLD_LANE[i][0] - OLD_LANE[i - 1][0]) * t, OLD_LANE[i - 1][1] + (OLD_LANE[i][1] - OLD_LANE[i - 1][1]) * t], d = Math.hypot(q[0] - x, q[1] - z); if (d < least) { least = d; best = q; } }
    paths.push([[x, z], best]);
  }
  rects.push({ x: BUS_STOP.x + 0.4, z: BUS_STOP.z - 0.4, w: 8, d: 3.2, rotation: BUS_STOP.rotation });
  return { rects, paths };
}
const YARD = [{ x: HALL.x, z: HALL.z, w: HALL.w, d: HALL.d }, { x: HALL.gate.x, z: 26.8, w: HALL.gate.w + 4, d: 7.8 }];

/** The mesh data of all surfaces on a height field: { position, surf, index }. */
export function pavingData(heightAt) {
  const g = new Paving(heightAt), road = rounded(ROAD), { rects, paths } = doorsteps(), town = (p) => p.x > WALK_RANGE[0] && p.x < WALK_RANGE[1];
  for (const r of rects) g.rect(r, KIND.apron);
  g.band(road, -WALK[1], -WALK[0], KIND.walk, { keep: town });
  g.band(road, WALK[0], WALK[1], KIND.walk, { keep: town });
  g.rect(YARD[0], KIND.yard, { hole: { ...HALL.arena, radius: HALL.arena.radius - 0.1 } });
  g.rect(YARD[1], KIND.yard);
  g.rect(SQUARE, KIND.square);
  for (const p of paths) g.band(p, -0.85, 0.85, KIND.slabs);
  g.band(rounded(OLD_LANE), -1.5, 1.5, KIND.slabs);
  g.band(rounded(TEA_ROAD, 1.1), -1.75, 1.75, KIND.concrete);
  g.rect({ ...COURT, w: COURT.w + 3, d: COURT.d + 2 }, KIND.court);
  g.band(road, -ROAD_HALF, ROAD_HALF, KIND.asphalt);
  return { position: new Float32Array(g.p), surf: new Float32Array(g.surf), index: new Uint32Array(g.index), road };
}

/** Clears the grass and paints bare ground under everything this layer draws; for the map script, after the grading. */
export function pave(map) {
  const t = map.terrain, { rects, paths } = doorsteps();
  const line = (points, width) => { // in pieces: a stroke looks at its whole box, point by point
    for (let i = 0; i < points.length - 1; i += 8) { const area = { points: points.slice(i, i + 9).map(([x, z]) => [x, z]), width, falloff: 0.35 }; t.paint('grass', area, -1); t.paint('dirt', area, 1); }
  };
  const block = ({ x, z, w, d, rotation = 0 }) => { // a rectangle as strokes side by side, so that its corners are covered too
    const c = Math.cos(rotation), s = Math.sin(rotation), n = Math.max(1, Math.round((d + 0.6) / 2.4)), q = (d + 0.6) / n;
    const at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    for (let i = 0; i < n; i++) { const v = (i + 0.5) * q - (d + 0.6) / 2, l = w / 2 + 0.3 - q * 0.35; line([at(-l, v), at(l, v)], q * 1.5); }
  };
  line(rounded(ROAD), ROAD_HALF * 2 + 1);
  line(rounded(ROAD).filter(([x]) => x > WALK_RANGE[0] - 6 && x < WALK_RANGE[1] + 6), WALK[1] * 2 + 0.6);
  line(rounded(TEA_ROAD), 4.4);
  line(rounded(OLD_LANE), 3.8);
  for (const p of paths) line(p, 2.2);
  for (const r of [...rects, SQUARE, { ...COURT, w: COURT.w + 3, d: COURT.d + 2 }, ...YARD]) block(r);
}

// ------------------------------------------------------------------ material

const VERTEX_PARS = /* glsl */ `
#include <common>
attribute vec4 aSurf; // across, along, kind, half width (m)
attribute float aPool; // lamp light at night
varying vec4 vSurf;
varying float vPool;
`;
const PULL_VERTEX = /* glsl */ `
#include <fog_vertex>
vSurf = aSurf;
vPool = aPool;
{
  // The same pixel, a little nearer: over the terrain (whatever its detail level) and over the kinds below.
  float d = length(mvPosition.xyz);
  gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.2, 0.0035 + d * 0.00002 + aSurf.z * 0.0005 + (0.008 + aSurf.z * 0.003) / max(d, 0.5))), 1.0);
}
`;
const FRAGMENT_PARS = /* glsl */ `
#include <common>
varying vec4 vSurf;
varying float vPool;
uniform float uOmNight;
uniform vec2 uZebra[${ZEBRAS.length}]; // from, to along the road (m)
uniform vec2 uTown; // stretch of the main street inside the town
uniform vec2 uCourt; // half length, half width of the court
float rdHash(vec2 p) { return scHash(p + 512.0); }
/** Cover of a line of half width w at distance x from its middle, a pixel being a metres wide. */
float rdLine(float x, float w, float a) { return clamp((w - abs(x)) / a + 0.5, 0.0, 1.0) * min(1.0, 2.0 * w / a); }
/** Darkness of the joints of a grid: p in cells, w: half width in cells. */
float rdJoint(vec2 p, vec2 w, vec2 a) { vec2 f = abs(fract(p - 0.5) - 0.5); vec2 j = clamp((w - f) / a + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * w / a); return max(j.x, j.y); }
vec3 roadSurface(out float paint) {
  float u = vSurf.x, s = vSurf.y, kind = floor(vSurf.z + 0.5), half_ = vSurf.w;
  vec2 q = vec2(u, s), px = fwidth(q) + 1e-4;
  vec2 w = vOmWorld.xz;
  float broad = scNoise(w * 0.21), fine = scNoise(w * 2.3);
  float edge = half_ - abs(u);
  paint = 0.0;
  vec3 c;
  if (kind > 6.5) { // asphalt
    c = mix(vec3(0.185, 0.2, 0.225), vec3(0.25, 0.262, 0.28), broad * 0.7 + fine * 0.3);
    float ruts = exp(-pow((abs(abs(u) - 1.5) - 0.68) * 4.0, 2.0)); // where the wheels run
    c *= 1.0 - 0.07 * ruts;
    // Mended patches, square and darker, with a sealed rim.
    vec2 cell = vec2(floor(u / 3.0), floor(s / 11.0));
    float h = rdHash(cell);
    if (h > 0.74) {
      vec2 f = vec2(fract(u / 3.0) * 3.0 - 1.5, fract(s / 11.0) * 11.0 - 5.5), r = vec2(0.85 + 0.4 * rdHash(cell + 7.0), 1.2 + 2.6 * rdHash(cell + 13.0));
      float d = max(abs(f.x) - r.x, abs(f.y) - r.y);
      c = mix(c, c * 0.8, clamp(0.5 - d / max(px.x, px.y), 0.0, 1.0));
      c = mix(c, c * 0.74, rdLine(d, 0.05, max(px.x, px.y)));
    }
    float worn = 0.72 + 0.28 * smoothstep(0.25, 0.6, fine * 0.6 + broad * 0.5);
    float zebra = 0.0, clear = 1.0;
    for (int i = 0; i < ${ZEBRAS.length}; i++) {
      vec2 z = uZebra[i];
      zebra = max(zebra, step(z.x, s) * step(s, z.y));
      clear *= 1.0 - step(z.x - 1.6, s) * step(s, z.y + 1.6);
      paint = max(paint, max(rdLine(s - z.x + 1.35, 0.16, px.y) * step(u, 0.0), rdLine(s - z.y - 1.35, 0.16, px.y) * step(0.0, u)) * step(abs(u), 2.7) * 0.92);
    }
    paint = max(paint, zebra * rdLine(fract(u / 0.92 + 0.5) * 0.92 - 0.46, 0.235, px.x) * step(abs(u), 2.78));
    float town = step(uTown.x, s) * step(s, uTown.y);
    float dash = mix(rdLine(fract(s / 7.0) * 7.0 - 3.5, 2.1, px.y), 1.0, town);
    float mid = rdLine(u, 0.075, px.x) * dash * clear;
    c = mix(c, vec3(0.93, 0.62, 0.12), mid * worn * 0.95);
    paint = max(paint, rdLine(abs(u) - 2.78, 0.07, px.x) * mix(1.0, clear, 1.0)) * worn;
    c = mix(c, vec3(0.83, 0.82, 0.77), paint);
    c = mix(c, vec3(0.42, 0.4, 0.33), (1.0 - smoothstep(0.0, 0.16, edge + (fine - 0.5) * 0.16)) * 0.7);
  } else if (kind > 5.5) { // basketball court
    vec2 p = vec2(u, s), h = uCourt, a = vec2(abs(u), s);
    float pw = max(px.x, px.y), inside = step(a.x, h.x) * step(abs(a.y), h.y);
    c = mix(vec3(0.2, 0.42, 0.34), vec3(0.235, 0.475, 0.38), broad);
    c = mix(vec3(0.66, 0.27, 0.17) * (0.94 + 0.12 * broad), c, inside);
    vec2 key = vec2(h.x - a.x - 2.9, a.y);
    float box = max(abs(key.x) - 2.9, abs(key.y) - 2.45);
    c = mix(c, vec3(0.78, 0.38, 0.2) * (0.95 + 0.1 * broad), step(box, 0.0) * inside);
    float r = length(vec2(h.x - a.x - 1.575, a.y)), line = 0.05, l = 0.0;
    l = max(l, rdLine(max(a.x - h.x, abs(a.y) - h.y), line, pw));
    l = max(l, (rdLine(u, line, pw) + rdLine(length(p) - 1.8, line, pw)) * inside);
    l = max(l, rdLine(box, line, pw) * inside);
    l = max(l, rdLine(length(vec2(h.x - a.x - 5.8, a.y)) - 1.8, line, pw) * inside * step(a.x, h.x - 5.8));
    l = max(l, rdLine(min(r, 1e3) - 6.6, line, pw) * step(abs(a.y), 6.4) * inside);
    c = mix(c, vec3(0.88, 0.87, 0.8), min(l, 1.0) * (0.75 + 0.25 * fine));
  } else if (kind > 4.5) { // concrete road
    c = mix(vec3(0.55, 0.52, 0.45), vec3(0.67, 0.635, 0.555), broad * 0.7 + fine * 0.3);
    float slab = floor(s / 4.5);
    c *= 0.95 + 0.09 * rdHash(vec2(slab, 3.0));
    c *= 1.0 - 0.32 * rdLine(fract(s / 4.5) * 4.5 - 2.25 - 2.21, 0.035, px.y);
    c *= 1.0 - 0.05 * rdLine(fract(s / 0.18) * 0.18 - 0.09, 0.03, px.y);
    c = mix(c, vec3(0.36, 0.42, 0.2), (1.0 - smoothstep(0.0, 0.34, edge + (fine - 0.5) * 0.4)) * 0.6);
  } else if (kind > 3.5) { // stone slabs of the lane
    float row = floor(s / 0.74), n = half_ > 1.2 ? 3.0 : 2.0, shift = (rdHash(vec2(row, 1.0)) - 0.5) * 0.5;
    vec2 g = vec2((u / (2.0 * half_) + 0.5) * n + shift, s / 0.74);
    vec2 cell = floor(g);
    float t = rdHash(cell + 40.0);
    c = mix(vec3(0.43, 0.43, 0.41), vec3(0.6, 0.575, 0.51), t) * (0.93 + 0.14 * fine);
    c = mix(c, vec3(0.5, 0.52, 0.55), step(0.8, rdHash(cell + 90.0)) * 0.6);
    float j = rdJoint(g + (scNoise(w * 5.0) - 0.5) * vec2(0.02, 0.035), vec2(0.016, 0.028), px * vec2(n / (2.0 * half_), 1.0 / 0.74));
    c = mix(c, mix(vec3(0.17, 0.17, 0.13), vec3(0.25, 0.33, 0.12), smoothstep(0.4, 0.7, broad)), j * 0.85);
    c = mix(c, vec3(0.3, 0.38, 0.16), (1.0 - smoothstep(0.0, 0.3, edge + (fine - 0.5) * 0.45)) * 0.75);
  } else if (kind > 2.5) { // the square: warm paving in big diamonds, a band of brick round it
    vec2 g = q / 0.62;
    g.x += step(1.0, mod(floor(g.y), 2.0)) * 0.5;
    float t = rdHash(floor(g) + 9.0);
    vec2 dia = vec2(q.x + q.y, q.x - q.y) / 7.6;
    vec2 df = abs(fract(dia) - 0.5);
    float ring = smoothstep(0.0, max(px.x, px.y) / 3.0, max(df.x, df.y) - 0.435);
    c = mix(vec3(0.72, 0.63, 0.5), vec3(0.8, 0.71, 0.57), t);
    c = mix(c, mix(vec3(0.63, 0.4, 0.29), vec3(0.7, 0.46, 0.33), t), ring);
    vec2 b = vec2(${(SQUARE.w / 2).toFixed(1)}, ${(SQUARE.d / 2).toFixed(1)}) - abs(q);
    float rim = min(b.x, b.y);
    c = mix(c, mix(vec3(0.6, 0.36, 0.26), vec3(0.68, 0.43, 0.31), t), step(rim, 1.24));
    c = mix(c, vec3(0.8, 0.76, 0.68), step(rim, 0.3));
    c *= (0.95 + 0.1 * broad) * (1.0 - 0.26 * rdJoint(g, vec2(0.018), px / 0.62));
  } else if (kind > 1.5) { // yard of the hall: sun-warmed threshing floor
    c = mix(vec3(0.78, 0.66, 0.47), vec3(0.87, 0.755, 0.55), broad * 0.75 + fine * 0.25);
    vec2 g = q / 2.0;
    c *= 0.95 + 0.09 * rdHash(floor(g) + 3.0);
    c = mix(c, vec3(0.74, 0.44, 0.3), step(0.5, mod(floor(g.x), 4.0) == 0.0 && mod(floor(g.y), 4.0) == 0.0 ? 1.0 : 0.0) * 0.55);
    c *= 1.0 - 0.2 * rdJoint(g, vec2(0.01), px / 2.0);
    float pw = max(px.x, px.y), l = 0.0;
    vec2 yard = vec2(abs(q.x) - 11.0, q.y - 16.0); // two small yards, framed in grain yellow
    l = max(l, rdLine(max(abs(yard.x) - 6.9, abs(yard.y) - 4.9), 0.07, pw));
    c = mix(c, vec3(0.9, 0.62, 0.17), l * 0.85 * (0.8 + 0.2 * fine));
    float r = length(q - vec2(0.0, -2.0));
    c = mix(c, vec3(0.9, 0.62, 0.17), rdLine(r - 9.6, 0.08, pw) * 0.85 * step(15.0, half_));
  } else if (kind > 0.5) { // pavement: small tiles, a guiding strip, kerb stones
    float o = abs(u);
    vec2 g = vec2(o, s) / 0.4;
    float t = rdHash(floor(g) + 21.0);
    c = mix(vec3(0.68, 0.61, 0.53), vec3(0.77, 0.7, 0.61), t);
    c = mix(c, vec3(0.7, 0.5, 0.41), step(0.5, mod(floor(g.x) + floor(g.y), 2.0)) * 0.42);
    c = mix(c, vec3(0.86, 0.67, 0.27) * (0.94 + 0.1 * t), step(abs(o - 4.6), 0.2));
    c *= 1.0 - 0.2 * rdJoint(g, vec2(0.022), px / 0.4);
    vec3 kerb = vec3(0.8, 0.775, 0.71) * (0.94 + 0.1 * rdHash(vec2(floor(s / 0.95), 5.0))) * (1.0 - 0.3 * rdLine(fract(s / 0.95) * 0.95 - 0.475 - 0.45, 0.02, px.y));
    c = mix(c, kerb, step(o, 3.2));
    c *= 0.95 + 0.1 * broad;
  } else { // aprons of the houses
    vec2 g = q / 0.8;
    c = mix(vec3(0.7, 0.655, 0.565), vec3(0.775, 0.73, 0.635), broad * 0.6 + 0.4 * rdHash(floor(g) + 60.0));
    c *= (0.96 + 0.08 * fine) * (1.0 - 0.2 * rdJoint(g, vec2(0.014), px / 0.8));
  }
  return c;
}
`;
const COLOR_FRAGMENT = /* glsl */ `
#include <color_fragment>
float rdPaint;
diffuseColor.rgb = roadSurface(rdPaint);
`;
const POOL_FRAGMENT = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.66, 0.32) * (vPool * uOmNight * 1.15);
`;

function roadMaterial(uniforms) {
  const mat = new MeshToonMaterial();
  applyLighting(mat, {
    key: 'town-roads', uniforms,
    lit: { bands: 2, softness: 0.09, mid: 0.8, noise: 0, shadowTint: 0.25, rim: 0, detail: 'none' },
    vertex: [['#include <common>', VERTEX_PARS], ['#include <fog_vertex>', PULL_VERTEX]],
    fragment: [['#include <common>', '#include <common>\n#define TOWN_ROAD'], ['#include <color_fragment>', COLOR_FRAGMENT], ['#include <emissivemap_fragment>', POOL_FRAGMENT]],
  });
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patch(shader, renderer);
    // After the lighting's own declarations: the surfaces use its scene noise and world position.
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${FRAGMENT_PARS.replace('#include <common>\n', '')}\nvoid main() {`);
  };
  mat.name = 'town-roads';
  return mat;
}

/** Map layer: map.layer((ctx) => createRoads(ctx)); call it after the lamps and houses are placed (their light falls on it). */
export function createRoads(ctx) {
  const { map, terrain } = ctx, data = pavingData((x, z) => terrain.heightAt(x, z)), n = data.position.length / 3;
  const normal = new Float32Array(n * 3), pool = new Float32Array(n), v = new Vector3(), P = data.position;
  const lamps = lampsOf(map).map((l) => ({ x: l.x, z: l.z, y: l.y, k: 0.55 * l.strength * Math.min(1.4, l.r), r: 2.4 + l.r * 1.7 }));
  for (const s of signPanels(map)) if (s.id.startsWith('in-')) lamps.push({ x: s.x, z: s.z, y: s.y, k: 0.55, r: 2.4 + s.w * 0.42 });
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], z = P[i * 3 + 2];
    terrain.normalAt(x, z, v).toArray(normal, i * 3);
    let g = 0;
    for (const l of lamps) { const d = ((x - l.x) ** 2 + (z - l.z) ** 2) / (l.r * l.r); if (d < 6) g += l.k * Math.exp(-d); }
    pool[i] = Math.min(1.3, g);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(P, 3));
  g.setAttribute('normal', new BufferAttribute(normal, 3));
  g.setAttribute('aSurf', new BufferAttribute(data.surf, 4));
  g.setAttribute('aPool', new BufferAttribute(pool, 1));
  g.setIndex(new BufferAttribute(data.index, 1));
  g.boundingSphere = new Sphere(new Vector3(), Infinity);
  const walk = walkLine(data.road, 0.5), along = (x) => walk.reduce((b, p) => (Math.abs(p.x - x) < Math.abs(b.x - x) ? p : b)).s;
  const uniforms = {
    uOmNight: { value: 0 }, uZebra: { value: ZEBRAS.map((x) => new Vector2(along(x) - 1.7, along(x) + 1.7)) },
    uTown: { value: new Vector2(along(WALK_RANGE[0]), along(WALK_RANGE[1])) }, uCourt: { value: new Vector2(COURT.w / 2 - 0.4, COURT.d / 2 - 0.5) },
  };
  const mesh = new Mesh(g, roadMaterial(uniforms));
  mesh.name = 'town:roads';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = RENDER_ORDER.scatter + 1; // before the terrain, so that its pixels are only shaded once
  return { name: 'roads', object: mesh, triangles: data.index.length / 3, update() { uniforms.uOmNight.value = lampLight(); }, dispose() { g.dispose(); mesh.material.dispose(); } };
}
