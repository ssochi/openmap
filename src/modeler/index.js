// openmap modeler - Blender-style procedural modelling in plain JavaScript.
import './ops/edit.js';
import './ops/modifiers.js';
import './ops/shading.js';
import './boolean.js';
import './export.js';

export { PolyMesh, Vert, Face, mixVerts } from './PolyMesh.js';
export * from './primitives.js';
export * from './curves.js';
export * from './scatter.js';
export * from './math.js';

import { PolyMesh } from './PolyMesh.js';

/** Join several meshes into a new one: merge(a, b, c) or merge([a, b, c]). */
export function merge(...meshes) {
  const out = new PolyMesh();
  for (const m of meshes.flat()) if (m) out.join(m);
  return out;
}
