// Turning PolyMesh models into renderable three.js objects.
import { Group, InstancedMesh, Mesh } from 'three';
import { PolyMesh } from '../modeler/PolyMesh.js';
import { makeMaterial } from './materials.js';

/**
 * Split a PolyMesh into one { geometry, material, desc } part per material slot.
 * Parts are what gets drawn: one draw call each (or one InstancedMesh each).
 */
export function polyToParts(poly) {
  const parts = [];
  poly.materials.forEach((desc, slot) => {
    const faces = poly.faces.filter((f) => f.mat === slot);
    if (faces.length === 0) return;
    const sub = new PolyMesh();
    sub.faces = faces;
    sub.autoSmoothAngle = poly.autoSmoothAngle;
    const geometry = sub.toGeometry();
    geometry.clearGroups();
    const material = makeMaterial(desc, {
      vertexColors: geometry.hasAttribute('color'),
      wind: geometry.hasAttribute('wind'),
      category: poly.name ? poly.name.split('.')[0] : null,
    });
    parts.push({ geometry, material, desc });
  });
  return parts;
}

function setup(mesh, part, opts) {
  mesh.castShadow = opts.castShadow ?? (part.desc.castShadow !== false);
  mesh.receiveShadow = opts.receiveShadow ?? true;
  if (part.material.userData.depthMaterial) mesh.customDepthMaterial = part.material.userData.depthMaterial;
  return mesh;
}

/** PolyMesh -> THREE.Group with one Mesh per material. */
export function polyToObject(poly, opts = {}) {
  const group = new Group();
  group.name = poly.name || '';
  for (const part of polyToParts(poly)) group.add(setup(new Mesh(part.geometry, part.material), part, opts));
  return group;
}

/** PolyMesh parts -> one InstancedMesh per material, sharing `matrices` (Matrix4[]). */
export function partsToInstanced(parts, matrices, opts = {}) {
  const group = new Group();
  for (const part of parts) {
    const im = new InstancedMesh(part.geometry, part.material, matrices.length);
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    group.add(setup(im, part, opts));
  }
  return group;
}
