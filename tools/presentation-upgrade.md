# Shared presentation upgrade

The changes in this branch are presentation-only: course terrain, physics
heights, shot and collision rules, tournament and multiplayer state stay as
they were. The only change in game.ts feeds shoreline distance to the audio
mixer. Higher-detail settings still request the original quality tiers.

## Coast, inland water and natural surfaces

- The old coast shader mistook the shallow-looking coastal elevation raster
  for offshore bathymetry. The new optical depth uses distance from mapped
  dry land to derive a plausible offshore slope **for rendering only**. It is
  not a measured bathymetric survey or a change to the playable heightfield.
  Breaking waves are concentrated near shore; irregular wave packets and
  multiple crossed swell directions, scattered offshore whitecaps and
  distance-filtered reflections replace the strongly repeating rows. Wet
  sand and swash are linked to tide height. Coastal sand is distinguished
  from golf bunkers.
- Inland water uses actual local raster depth, freshwater Fresnel
  reflectance, wavelength- and wind-dependent ripple variation, absorption
  and a high-quality reflection mip path.
- Ground detail is warped on staggered scales, retaining the mapped
  boundaries and course-specific palettes. Mowing stripes remain on the
  intentionally striped courses; links/native fescue fairways lose the
  artificial stripes. Sand and rough have varied grain, compacted areas,
  and filtered detail that fades at distance.
- Grass and native prairie share deterministic per-cell phase, transpose
  and reflection variations. Their blade counts and field masks are
  unchanged: moving the camera does not re-randomize the vegetation.
  Native desert scrub no longer uses a periodic sine field for its
  distribution.
- Generic buildings use the already-credited Poly Haven plaster normal,
  wood grain, stone normal and gravel maps. Window frames, mortars and
  roofing have small lighting relief without changing their shape. Flag
  cloth now receives lighting normals matching its moving folds.

## Shared tree renderer

Models are selected by projected crown significance, complexity, quality
level, view direction, and a global detailed-triangle budget. Other trees
remain present as improved color/normal/depth impostors. The shadow pass
uses economical light-facing crown silhouettes for distant casters, with
detailed geometry retained nearby, rather than submitting every nearby
full tree to the shadow map. This is shared by all courses and species.
No tree is intentionally removed from the course data or collision map.

The following is a geometry-work estimate using actual course placements
and model index counts, with High quality, at tee locations. It is **not
a hardware GPU timing or FPS benchmark**. It excludes all non-tree shader
and pixel-overdraw costs. It compares the renderer mechanism before any
separate asset optimization, using the atlas cell size (384) as its projected
height proxy before the final viewport-height refinement. Baseline card
triangles that did not actually cast shadows are subtracted from the table.

| Course / hole | Previous tree shadow triangles | Adaptive tree shadow triangles |
|---|---:|---:|
| Southern Hills 1 | 2,053,470 | 33,448 |
| Southern Hills 9 | 2,399,996 | 197,676 |
| Paa-Ko Ridge 1 | 1,501,720 | 163,846 |
| Paa-Ko Ridge 9 | 2,568,044 | 202,406 |
| Dam 9 hole 1 | 1,358,382 | 154,712 |
| Dam 9 hole 9 | 1,632,876 | 131,352 |

These results must not be extrapolated directly to frame rate. Rendering
hardware, view, weather, graphics quality and screen resolution all matter.

## Audio and licensing

See [Audio recording sources and licenses](../public/assets/sounds-CREDITS.txt).
Recorded source excerpts and the deterministic packer are kept in the
repository. New sources include direct field recordings and recorded Foley;
their credits, license, substitutions, and editing are disclosed individually.
The bank uses recorded takes and seamless loops with game-clock scheduling
and positional mixing instead of runtime sound synthesis.

## Rebuilt shared species inputs

The renderer also receives lower-complexity, more articulated existing pine,
juniper, elm and hardwood models. These replace shared species assets, not
individual course trees. On the actual Southern Hills species mix the
unrestricted full-detail geometry proxy falls roughly 47%; Paa-Ko roughly
50%. This is additional to (not multiplied into) the renderer-only table.
Placement, model IDs, declared tree heights, collision specs, and existing
CC0 foliage photos remain unchanged. See [tree-detail.md](tree-detail.md)
for reproduction, individual model counts, and visual comparison caveats.
