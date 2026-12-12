// Render order and shadow layer contract.
//
// Opaque objects draw in RENDER_ORDER order (three sorts by renderOrder first, then front to back), so the
// cheap-but-dense things that cover most of the screen (grass, scattered plants and trees) fill the depth
// buffer before the expensive full-screen shaders run: terrain, then the distant backdrop, then the sky
// (drawn last at the far plane with depthTest on, so it only shades pixels nothing else covered).
// Transparent objects (water, particles) keep three's back-to-front sorting inside their own list.
//
// SHADOW_LAYERS name the object layers that sun shadow lights render. Every object stays on layer 0 for
// the main camera; casters also enable the layer of each shadow light they belong to (near: small and
// close casters, far: trees, big rocks, terrain), so a light can refresh its own caster set on its own
// schedule.

export const RENDER_ORDER = Object.freeze({
  grass: 0,
  scatter: 0,
  terrain: 10,
  backdrop: 20,
  sky: 30,
  water: 40,
  particles: 50,
});

export const SHADOW_LAYERS = Object.freeze({
  near: 1,
  far: 2,
});
