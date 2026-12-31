# Handoff: better trees and vegetation (delete this file before merging)

Asked by Jeremiah on 2026-12-30: "Now do the better trees upgrade. Same as before, log progress in case you get cut off mid-run", then "Do the same for all of the vegetation in the game".

**Rules.** WebGPU renderer only (`src/render/gpu/`). Leave WebGL, course data and physics alone. Close-up and midrange looks stay or improve. Equal or better speed, iPhone above all (up to 1 ms for trees). No new textures or shaders per course. Open a pull request, and do not merge it without Jeremiah's word.

**What was seen at phone Medium.** Crowns 20 to 80 m away look like piles of flat angular cards with hard square edges; whole crowns are lit evenly, so they lack volume; close conifer leaves are streaky; the ground under trees gets sun shade but little loss of skylight.

## Plan and state
1. [ ] Leaves, crowns and hand-over to distant trees: `gpu/trees.ts`
2. [ ] Skylight dimmed under crowns, from the tree shade already baked into the ground's cover map: `gpu/ground.ts`
3. [ ] Same treatment for bushes, gorse, desert plants, heather, wiregrass and tall grass
4. [ ] Before and after pictures, cost, README ("The WebGPU picture"), `npm test`, pull request

## How to check
`npm run build`, `npx vite preview --port 4173`, then `tools/compare-renderers.mjs` for trees and `tools/vegetation-shots.mjs` for grass and gorse. Two at a time at most.
