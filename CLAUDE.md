# openmap — guide for agents

openmap is a toolkit for assembling Zelda-BotW-style stylised maps with three.js. Nothing is generated
automatically: you (the agent) write a short map script, look at screenshots, and iterate.

## The loop

1. Write or edit `maps/<name>.js` (API: `docs/world.md`; assets: `node tools/assets.mjs` or `docs/assets.md`).
2. Render: `node tools/shot.mjs out/a.png "?map=<name>&view=top" out/b.png "?map=<name>&cam=x,y,z&look=x,y,z"`.
   Each shot takes ~5 s and prints `map.describe()` (height range, water bodies, instance counts).
3. Open the PNGs with the Read tool, judge the result, adjust, repeat.
   Start with `view=top` for layout, then eye-level shots (camera ~1.7 m above `terrain.heightAt`).
   Re-render to a new file name each time (an image viewer may cache by path).
   Look at more than noon: `&tod=<hours>` (e.g. 7.5, 17.5, 23), `&weather=overcast|misty|storm`, `&particles=fireflies`.

Typical script order: sculpt terrain -> water (`sea`, `lake`, `river`) -> paths -> biome recipes
(`map.forest / meadow / shore / rocks`) -> detail with `map.scatter` rules and hand-placed `map.place` landmarks
-> animals with `map.wildlife()` (`docs/wildlife.md`).

New assets: add a `defineAsset(...)` generator under `src/assets/` using the modeler (`docs/modeler.md`),
import it from `src/assets/index.js`, and inspect it with `node tools/shot.mjs out/x.png "?gallery=<prefix>&n=3"` (`&seeds=4,9`, `&labels=0`, `&cam=`/`&look=` for close-ups).
Trees and bushes swap to lighter levels with distance: `node tools/lod-check.mjs <asset,...> [--mobile]` must stay within ~10 %.
After adding or changing assets, regenerate the catalogue: `node tools/assets.mjs --md > docs/assets.md`.

## Layout

- `src/modeler/` Blender-style modelling library (PolyMesh, operators, modifiers, curves, scatter). Pure JS, runs in Node.
- `src/assets/` parametric seeded asset generators + registry (`defineAsset`, `buildAsset`, `listAssets`).
- `src/world/` Terrain, Water, Grass, Scatter and the `WorldMap` façade.
- `src/render/` shared stylised lighting + material descriptors, cascaded shadows, time of day / weather presets,
  sky, particles, post-processing (`docs/render.md`, `docs/render-sky.md`, `docs/render-post.md`).
- `src/viewer/` browser viewer (`?map=`, `?gallery=`, `?example=`). `tools/shot.mjs` drives it headlessly.
- `src/explore/` real-time explorer (walk / fly / orbit, Chinese UI) for people; `node tools/artifact.mjs` packs it into one
  self-contained page (`out/explore/index.html`), `node tools/artifact-check.mjs` checks it in a sandboxed iframe with a strict CSP
  (`docs/explore.md`). New maps appear there once listed in `src/explore/catalog.js`.
- `maps/` map scripts. `examples/` modeler showcases. `tests/` node:test suites. `docs/` reference (Chinese).

## Rules

- Y is up, metres, north = -Z. Models stand on y = 0 centred on the origin.
- Determinism: randomness only from seeded `rng(seed)` / `new Noise(seed)`; never `Math.random()`.
- Colour models with vertex/face colours and keep material `color` white; expose colours and sizes as asset `params`.
- Budget: small plants <= ~150 tris, bushes <= ~1500, trees <= ~3500, rocks <= ~700 (everything is GPU-instanced).
- Run `npm test` before committing. `out/` is scratch (git-ignored).
- Modeler operators are checked against real Blender: `node tools/parity.mjs [word...]` (needs
  `python3 -m venv .venv-bpy && .venv-bpy/bin/pip install bpy`). When you add or change an operator that has a
  Blender equivalent, add a case under `tools/parity/cases/` and keep the suite matching.
- Docs are written in Chinese; code, comments and identifiers in English.
