# Handoff: frame blending and the cheaper ground

Temporary working notes. Delete this file before the pull request is merged. Branch: `claude/project-thread-ji7iws`.

**Asked by the owner (2026-12-31):** "Build frame blending and the cheaper ground". Open a pull request. **Never merge or push to `main`**: that publishes the live game, and the owner has not approved it.

What the owner was promised: blending sits behind a switch, off by default, so they can compare look and frame rate on an iPhone (Bethpage Black 1st tee, Medium, Sharpness Normal, frame rate shown, Battery saver off; it was 59 fps, 5 ms). The cheaper ground must not change the look. WebGL, course data and physics stay untouched.

## State

- [x] Frame blending written, builds, runs in software rendering with no errors. Still pictures: dotted shadow edges on the tee are gone, tree cross-fade is smoother.
- [ ] Look at moving pictures: trails behind golfer, club, ball; softness of swaying grass and leaves.
- [ ] Cheaper ground: **not started**.
- [ ] Tests: add some (below), run `npm run build`, `npx vitest run webgpu graphics terrain`, then `npm test`.
- [ ] README section "The WebGPU picture": a paragraph on blending and on the ground.
- [ ] Pull request.

## How blending works

- `src/render/gpu/steady.ts`: `grain()` replaces `interleavedGradientNoise` in shadows, trees, far grass and gorse, and turns each frame. Things that stand still are drawn up to 0.35 pixel aside (`SHIFT`, in `setupVertex`). Both uniforms are 0 while blending is off, so the shaders are the same either way.
- What moves by itself is never blended. The scene's alpha channel says how much of a pixel may be: moving solids write 0 (`setupOutput`), see-through things take away their share and leaves do not write (`keepShare`, which wraps three's pipeline builder). "Moving" is `dryIn()` or `userData.moves` (flag cloth, traffic, debris, collectors, drinks carts, driveway).
- `src/render/gpu/film.ts`: the `settle` pass finds each point in the previous picture from depth and the two camera matrices, holds it to the colours near by, and mixes. `picture` is what later passes read. History is dropped on jumps, resize and a new scene.
- MSAA stays at 4 samples on purpose: another count rebuilds every shader and has crashed Safari.
- Setting: `blend` in `src/render/graphics.ts`, switch in `src/game/graphicsMenu.ts`.
- Not blended on purpose: grain of the soft-shade pass (`occlude`), which is already smoothed.

## The cheaper ground: plan

On the owner's iPhone the ground is the dearest part: about 10 of 34 ms at Normal, 20 of 42 at Sharpest (bench figures; trust the shares only). Most cost does not depend on pixel count.

1. `src/render/terrain.ts`: far tiles never get coarser than 4 m, so far triangles are thinner than a pixel and each far ground pixel is worked out about 2.4 times, near the horizon 8. Add a coarser level (about 12 m) for blocks beyond about 600 m, hills and skirts kept so no gaps show, and draw blocks front to back. The file is shared with WebGL: keep WebGL's picture the same or make the level WebGPU only. `test/terrain.test.ts` covers it.
2. `src/render/gpu/ground.ts`, `turf.ts`: many texture reads happen at every distance. Skip those whose weight is already 0 (`far`, `mid`), with `textureSampleLevel` so branches are allowed. The shader uses 15 of 16 textures. Never take `dFdx` of a long calculation: iPhones show mesh dots.

## Checking

```
npm ci && npm run build && npx vite preview --port 4173 &
PHONE=1 QUALITY=medium WIDTH=390 HEIGHT=844 TAKES='{"off":{"blend":false,"frames":2},"on":{"blend":true,"frames":12},"mon":{"blend":true,"frames":9,"move":0.03,"swing":0.02}}' \
  node tools/blend-shots.mjs $(node -e "console.log(require.resolve('playwright'))") /tmp/out webgpu southern-tee
```

A frame takes about 5 s in software; two views at once is the most that helps. `move` is metres the camera slides a frame, `swing` seconds of swing a frame. The `flicker` it prints is always 0 for now: a fault in the script, not a result. `tools/blend-shots.mjs` is a working copy of `compare-renderers.mjs`; delete it or fold it in before merging.

Tests worth adding: saves keep `blend` and default to off; `shiftOf` averages to about 0 and stays under half a pixel; `moves()` for flag cloth and people; `outside` target and small mirror still have the film's 4 samples.
