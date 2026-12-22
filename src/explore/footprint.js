// Collision circles of a prop, fitted to its mesh: the triangles are cut to the height band a walker's body
// takes up, drawn into a small grid seen from above, and the solid cells are covered with a few circles.
// Pure (typed arrays, no three.js, no DOM). props.js feeds it the models of a map once, while it loads.

/** Height band of the walker's body above the ground (m): below it feet step over things. */
export const BODY_LOW = 0.35;
export const BODY_HIGH = 1.95;
/** Props (or separate pieces of one) that end below this height are stepped over (m). */
export const STEP_OVER = 0.7;

const GROW = 0.06; // circles reach this far beyond the outline (m)
const MISS = 0.1; // outline left outside the circles at most (m): the body keeps the eye out of it
const MAX_CIRCLES = 64;

const _poly = new Float64Array(24), _clip = new Float64Array(24); // up to 8 corners x, y, z

/** Cuts the polygon in _poly (n corners) at height y, keeping the side `sign`. Returns the corner count. */
function clipAt(n, y, sign) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = i * 3, b = ((i + 1) % n) * 3;
    const da = (_poly[a + 1] - y) * sign, db = (_poly[b + 1] - y) * sign;
    if (da >= 0) {
      _clip[m * 3] = _poly[a]; _clip[m * 3 + 1] = _poly[a + 1]; _clip[m * 3 + 2] = _poly[a + 2];
      m++;
    }
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db);
      _clip[m * 3] = _poly[a] + (_poly[b] - _poly[a]) * t;
      _clip[m * 3 + 1] = y;
      _clip[m * 3 + 2] = _poly[a + 2] + (_poly[b + 2] - _poly[a + 2]) * t;
      m++;
    }
  }
  for (let i = 0; i < m * 3; i++) _poly[i] = _clip[i];
  return m;
}

/** Calls put(x, y, z) for points on the polygon in _poly, close enough to touch every cell it crosses. */
function draw(n, cell, put) {
  if (n < 2) return;
  for (let e = 0; e < n; e++) {
    const p = e * 3, q = ((e + 1) % n) * 3;
    const len = Math.max(Math.abs(_poly[q] - _poly[p]), Math.abs(_poly[q + 2] - _poly[p + 2]));
    const m = Math.ceil((len / cell) * 2) + 1;
    for (let s = 0; s < m; s++) {
      const t = s / m;
      put(_poly[p] + (_poly[q] - _poly[p]) * t, _poly[p + 1] + (_poly[q + 1] - _poly[p + 1]) * t, _poly[p + 2] + (_poly[q + 2] - _poly[p + 2]) * t);
    }
  }
  for (let e = 1; e < n - 1; e++) {
    const p = e * 3, q = p + 3;
    const ux = _poly[p] - _poly[0], uy = _poly[p + 1] - _poly[1], uz = _poly[p + 2] - _poly[2];
    const vx = _poly[q] - _poly[0], vy = _poly[q + 1] - _poly[1], vz = _poly[q + 2] - _poly[2];
    const m = Math.ceil((Math.max(Math.abs(ux), Math.abs(uz), Math.abs(vx), Math.abs(vz)) / cell) * 1.5);
    if (m < 2 || Math.abs(ux * vz - uz * vx) < cell * cell * 0.25) continue; // the outline covered it
    for (let s = 1; s < m; s++) {
      for (let r = 1; r < m - s; r++) put(_poly[0] + (ux * s + vx * r) / m, _poly[1] + (uy * s + vy * r) / m, _poly[2] + (uz * s + vz * r) / m);
    }
  }
}

/** Squared distances (in cells) to the nearest zero of `f` along one line; the usual lower-envelope pass. */
function distanceLine(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const p = v[k];
      s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p);
    } while (s <= z[k] && --k >= 0);
    k++;
    v[k] = q; z[k] = s; z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[v[k]];
  }
}

/**
 * Circles [x, z, radius, ...] around the parts of a triangle soup that a walker would run into.
 * tris: 9 numbers per triangle (x, y, z of the corners), y = height above the ground, metres.
 *   scale      metres per unit of `tris` (heights and tolerances are in metres)
 *   depth      the ground lies this far above y = 0 (m)
 *   minRadius  thinner pieces are left out (twigs on a trunk), metres
 *   bulk       a massive body that may be open where it sinks into the ground (cliffs): everything under its
 *              top is solid, not only what its outline encloses at body height
 */
export function fitCircles(tris, { scale = 1, depth = 0, minRadius = 0, bulk = false } = {}) {
  const lo = (BODY_LOW + depth) / scale, hi = (BODY_HIGH + depth) / scale, step = (STEP_OVER + depth) / scale;
  const grow = GROW / scale, miss = MISS / scale;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
  for (let i = 0; i < tris.length; i += 9) {
    const y = Math.max(tris[i + 1], tris[i + 4], tris[i + 7]);
    if (y < lo || (!bulk && Math.min(tris[i + 1], tris[i + 4], tris[i + 7]) > hi)) continue;
    if (y > top) top = y;
    for (let k = i; k < i + 9; k += 3) {
      if (tris[k] < x0) x0 = tris[k];
      if (tris[k] > x1) x1 = tris[k];
      if (tris[k + 2] < z0) z0 = tris[k + 2];
      if (tris[k + 2] > z1) z1 = tris[k + 2];
    }
  }
  if (!(top >= step)) return [];

  // ---- grid: the outline of the slice, then everything it encloses
  const cell = Math.max(0.05 / scale, Math.min(0.2 / scale, Math.max(x1 - x0, z1 - z0) / 48), Math.max(x1 - x0, z1 - z0) / 160);
  const w = Math.ceil((x1 - x0) / cell) + 4, h = Math.ceil((z1 - z0) / cell) + 4;
  x0 -= cell * 1.5; z0 -= cell * 1.5; // free cells all around
  const solid = new Uint8Array(w * h), height = new Float32Array(w * h).fill(-Infinity);
  const mark = (x, y, z) => {
    const k = Math.floor((z - z0) / cell) * w + Math.floor((x - x0) / cell);
    solid[k] = 1;
    if (y > height[k]) height[k] = y;
  };
  // Lowest surface above body height per cell, and whether it faces up (then the cell is inside the body).
  const roof = bulk ? new Float32Array(w * h).fill(Infinity) : null, roofUp = bulk ? new Uint8Array(w * h) : null;
  let up = 0;
  const cover = (x, y, z) => {
    const k = Math.floor((z - z0) / cell) * w + Math.floor((x - x0) / cell);
    if (y < roof[k]) { roof[k] = y; roofUp[k] = up; }
  };
  for (let i = 0; i < tris.length; i += 9) {
    const a = tris[i + 1], b = tris[i + 4], c = tris[i + 7], most = Math.max(a, b, c), least = Math.min(a, b, c);
    if (most < lo) continue;
    if (bulk && most > hi) {
      up = (tris[i + 5] - tris[i + 2]) * (tris[i + 6] - tris[i]) - (tris[i + 3] - tris[i]) * (tris[i + 8] - tris[i + 2]) > 0 ? 1 : 0;
      for (let k = 0; k < 9; k++) _poly[k] = tris[i + k];
      draw(clipAt(3, hi, 1), cell, cover);
    }
    if (least > hi) continue;
    for (let k = 0; k < 9; k++) _poly[k] = tris[i + k];
    const n = clipAt(3, lo, 1);
    draw(n && clipAt(n, hi, -1), cell, mark);
  }
  if (bulk) {
    const inside = (k) => solid[k] || roofUp[k];
    for (let k = w; k < w * (h - 1); k++) {
      if (solid[k] || !roofUp[k] || !inside(k - 1) || !inside(k + 1) || !inside(k - w) || !inside(k + w)) continue; // stray cells of an overhang's rim
      solid[k] = 1;
      height[k] = roof[k];
    }
  }
  const stack = new Int32Array(w * h);
  let sp = 0;
  stack[sp++] = 0;
  solid[0] = 2; // 2 = outside
  while (sp) {
    const k = stack[--sp], x = k % w;
    if (x > 0 && !solid[k - 1]) { solid[k - 1] = 2; stack[sp++] = k - 1; }
    if (x < w - 1 && !solid[k + 1]) { solid[k + 1] = 2; stack[sp++] = k + 1; }
    if (k >= w && !solid[k - w]) { solid[k - w] = 2; stack[sp++] = k - w; }
    if (k < w * (h - 1) && !solid[k + w]) { solid[k + w] = 2; stack[sp++] = k + w; }
  }
  for (let k = 0; k < w * h; k++) solid[k] = solid[k] === 2 ? 0 : 1;

  // ---- separate pieces that end below step height go
  const seen = new Uint8Array(w * h);
  let left = 0;
  for (let k = 0; k < w * h; k++) {
    if (!solid[k] || seen[k]) continue;
    let n = 0, high = -Infinity;
    stack[n++] = k;
    seen[k] = 1;
    for (let i = 0; i < n; i++) {
      const c = stack[i];
      if (height[c] > high) high = height[c];
      for (let dz = -w; dz <= w; dz += w) {
        for (let dx = -1; dx <= 1; dx++) {
          const o = c + dz + dx;
          if (solid[o] && !seen[o]) { seen[o] = 1; stack[n++] = o; }
        }
      }
    }
    if (high < step) for (let i = 0; i < n; i++) solid[stack[i]] = 0;
    else left += n;
  }
  if (!left) return [];

  // ---- distance of every solid cell to the free space around it
  const far = 1e9, size = Math.max(w, h);
  const dist = new Float64Array(w * h);
  const f = new Float64Array(size), d = new Float64Array(size), v = new Int32Array(size), z = new Float64Array(size + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = solid[y * w + x] ? far : 0;
    distanceLine(f, h, d, v, z);
    for (let y = 0; y < h; y++) dist[y * w + x] = d[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = dist[y * w + x];
    distanceLine(f, w, d, v, z);
    for (let x = 0; x < w; x++) dist[y * w + x] = Math.sqrt(d[x]);
  }

  // ---- cover: always the inscribed circle that covers most of what is left
  const reach = miss / cell - 0.5; // cells a circle covers beyond its inscribed radius
  const centres = [];
  for (let k = w + 1; k < w * h - w - 1; k++) {
    if (!solid[k]) continue;
    const e = dist[k] + 1e-6;
    if ((dist[k - 1] > e && dist[k + 1] > e) || dist[k - 1] > e + 0.72 || dist[k + 1] > e + 0.72 || dist[k - w] > e + 0.72 || dist[k + w] > e + 0.72) continue; // off the ridge
    centres.push(k);
  }
  const gain = new Int32Array(centres.length).fill(1 << 30);
  const visit = (k, take) => {
    const r = dist[k] + Math.max(0, reach), R = Math.floor(r), cx = k % w, cz = (k - cx) / w;
    let n = 0;
    for (let j = Math.max(0, cz - R); j <= Math.min(h - 1, cz + R); j++) {
      const half = Math.floor(Math.sqrt(r * r - (j - cz) ** 2));
      for (let i = j * w + Math.max(0, cx - half), e = j * w + Math.min(w - 1, cx + half); i <= e; i++) {
        if (solid[i] !== 1) continue;
        n++;
        if (take) solid[i] = 2;
      }
    }
    return n;
  };
  const least = Math.max(1, Math.min(left * 0.004, (miss / cell) ** 2 * 1.5));
  const out = [];
  while (left > 0 && out.length < MAX_CIRCLES * 3) {
    // Gains only shrink: a stale one that is not above the best so far need not be counted again.
    let best = -1, most = 0;
    for (let i = 0; i < centres.length; i++) {
      if (gain[i] <= most) continue;
      gain[i] = visit(centres[i], false);
      if (gain[i] > most) { most = gain[i]; best = i; }
    }
    if (best < 0 || most < least) break;
    const k = centres[best];
    left -= visit(k, true);
    gain[best] = 0;
    const r = (dist[k] - 0.5) * cell;
    if (r * scale < minRadius) continue;
    out.push(x0 + ((k % w) + 0.5) * cell, z0 + (Math.floor(k / w) + 0.5) * cell, r + grow);
  }
  return out;
}
