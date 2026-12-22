// Render order and shadow layer contract.
//
// Opaque objects draw in RENDER_ORDER order (three sorts by renderOrder first, then front to back), so the
// cheap-but-dense things that cover most of the screen (grass, scattered plants and trees) fill the depth
// buffer before the expensive full-screen shaders run: terrain, then the distant backdrop, then the sky
// (drawn last at the far plane with depthTest on, so it only shades pixels nothing else covered).
// Transparent objects (water, particles) keep three's back-to-front sorting inside their own list.
//
// SHADOW_LAYERS name the object layers the sun shadow cascades render besides layer 0 (nearest cascade
// first; phones have two, layers 1 and 2). An object on layer 0 is drawn by the camera and casts into every
// cascade; one that is only on a cascade's layer is a shadow-only caster for that cascade.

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
  mid: 2,
  far: 3,
});
