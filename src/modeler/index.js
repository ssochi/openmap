// openmap modeler - Blender-style procedural modelling in plain JavaScript.
import './ops/edit.js';
import './ops/modifiers.js';
import './ops/shading.js';
import './ops/edges.js';
import './ops/bevel.js';
import './ops/topology.js';
import './ops/decimate.js';
import './ops/deform.js';
import './ops/uv.js';
import './boolean.js';
import './export.js';

export { PolyMesh, Vert, Face, mixVerts, edgeKey } from './PolyMesh.js';
export { weightOf } from './ops/edges.js';
export { meshBVH, MeshBVH, Lattice, curvePath, falloff, angleNormals, keyWeights, trackQuat } from './ops/deform.js';
export * from './primitives.js';
export * from './curves.js';
export * from './scatter.js';
export * from './bezier.js';
export * from './skin.js';
export * from './remesh.js';
export * from './io.js';
export * from './math.js';

import { PolyMesh } from './PolyMesh.js';

/** Join several meshes into a new one: merge(a, b, c) or merge([a, b, c]). */
export function merge(...meshes) {
  const out = new PolyMesh();
  for (const m of meshes.flat()) if (m) out.join(m);
  return out;
}
