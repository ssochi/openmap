// Shader tier and feature flags shared by every openmap shader (stylised lighting, terrain, grass, sky,
// water, backdrop, particles).
//
// Contract: pick the tier and the flags BEFORE the first frame compiles a program. Modules that build
// shaders read shaderDefines() / defineBlock() when they create or patch a material and append
// shaderKey() to their customProgramCacheKey, so two tiers never share a cached program. Changing the
// tier or a flag later only reaches existing materials through refreshMaterials(root) (a full recompile,
// which phones cannot afford mid-session: the explorer fixes the tier once per page load).
//
//   tier 'full'    desktop shaders (default)
//   tier 'mobile'  cheaper variants guarded by #ifdef OM_MOBILE
//   flags          extra #defines named OM_<FLAG>, e.g. setShaderFlag('GRADE_FOLD', true) -> OM_GRADE_FOLD

export const SHADER_TIERS = Object.freeze(['full', 'mobile']);

let tier = 'full';
const flags = new Set();
let revision = 0;

function flagName(name) {
  const key = String(name).trim().toUpperCase().replace(/^OM_/, '');
  if (!/^[A-Z][A-Z0-9_]*$/.test(key)) throw new Error(`tier: bad shader flag name "${name}"`);
  return key;
}

/** Selects the shader tier ('full' | 'mobile'). Returns true when it changed. */
export function setShaderTier(name) {
  if (!SHADER_TIERS.includes(name)) throw new Error(`tier: unknown shader tier "${name}" (use ${SHADER_TIERS.join(' / ')})`);
  if (name === tier) return false;
  tier = name;
  revision++;
  return true;
}

export function getShaderTier() {
  return tier;
}

export function isMobileTier() {
  return tier === 'mobile';
}

/** Turns the #define OM_<NAME> on or off. Returns true when it changed. */
export function setShaderFlag(name, on = true) {
  const key = flagName(name);
  const had = flags.has(key);
  if (on) flags.add(key);
  else flags.delete(key);
  if (had === !!on) return false;
  revision++;
  return true;
}

export function getShaderFlag(name) {
  return flags.has(flagName(name));
}

/** Every flag that is on, sorted (without the OM_ prefix). */
export function shaderFlags() {
  return [...flags].sort();
}

/** The #defines of the current tier and flags, in three's material.defines form ({ OM_MOBILE: '' }). */
export function shaderDefines() {
  const d = {};
  if (tier === 'mobile') d.OM_MOBILE = '';
  for (const f of shaderFlags()) d[`OM_${f}`] = '';
  return d;
}

/** The same #defines as GLSL lines, for code that prepends to a shader source in onBeforeCompile. */
export function defineBlock() {
  return Object.keys(shaderDefines()).map((k) => `#define ${k}\n`).join('');
}

/** A short string that differs for every tier / flag combination: append it to customProgramCacheKey. */
export function shaderKey() {
  const f = shaderFlags();
  return `t:${tier}${f.length ? `;f:${f.join(',')}` : ''}`;
}

/** Counter that grows on every tier or flag change (cheap staleness check for caches). */
export function shaderRevision() {
  return revision;
}

/**
 * Marks every material under root (an Object3D, or an array of them) for recompilation so it picks up the
 * current tier and flags. Returns the number of materials touched. Expensive: avoid on phones after load.
 */
export function refreshMaterials(root) {
  const seen = new Set();
  const touch = (m) => {
    if (!m || seen.has(m)) return;
    seen.add(m);
    m.needsUpdate = true;
  };
  const visit = (o) => {
    if (!o) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) touch(m);
    touch(o.customDepthMaterial);
    touch(o.customDistanceMaterial);
  };
  for (const r of Array.isArray(root) ? root : [root]) {
    if (!r) continue;
    if (typeof r.traverse === 'function') r.traverse(visit);
    else visit(r);
  }
  return seen.size;
}

/** Test helper: back to the default state ('full', no flags). */
export function resetShaderTier() {
  if (tier !== 'full' || flags.size) revision++;
  tier = 'full';
  flags.clear();
}
