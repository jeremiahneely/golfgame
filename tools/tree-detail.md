# Near-tree detail rebake
The heavy tree sets previously shaded thousands of almost-overlapping leaf cards on each specimen. The updated full-detail models use the same packed format (16 bytes per foliage spray; indexed bark mesh) and the same game-tree IDs, heights, physics specifications and measured tree placements. Pine and juniper bark have deterministic regional growth forms instead of the former homogeneous mass. Species-specific color tint remains on the metadata. The elm and large hardwoods used at Southern Hills retain their original woody graph and photographed cards, reducing overdraw through stratified xyz/facing selection with larger, less repetitive leaf clusters. The other ten models are copied byte-for-byte, except slice offsets.

Sources:
* Original photographed needles/foliage: Poly Haven CC0 `pine_tree_01`, `fir_tree_01`, `island_tree_02`, `jacaranda_tree`, as composed by the existing bake-foliage.py and bake-junipers.py. These same atlas pixel files are retained; juniper's fir-based foliage is still an approximation, not a scanned juniper specimen. Original bark UV textures and original retained broadleaf bark from EZ-Tree (MIT).
* Appearance references, not shipped: [Paa-Ko Ridge course photo](https://www.si.com/golf/travel/feature-2018-05-15-paa-ko-ridge-golf-club-9-0-score), [Juniperus monosperma description and photos](https://www.conifers.org/cu/Juniperus_monosperma.php), [Southern Hills course tour](https://www.southernhillscc.com/course-tour), [Southern Hills PGA Championship page](https://www.pgachampionship.com/southern-hills-country-club).

Reproduce from pristine tree assets baked by the original scripts. Save the source tree JSON/base64 pairs in a separate directory, then:
```
python tools/rebake-tree-detail.py --input /path/to/original/assets --output public/assets
```
The command deliberately refuses input that has already been optimized. No new texture files or network requests are made. Model seeds and original metadata are deterministic. This tool is an offline asset update; runtime LOD and spatial culling are separate.

Validation: exact preservation of IDs/heights, unchanged model binary slices, valid packed offsets, indices, foliage directional axes, colors and nonzero sizes. Isolated preview uses decoded real sprite planes, actual texture cutouts and approximate CPU shading; it is not a WebGL frame-time benchmark. Full-detail triangle counts and projected spray area measure submitted geometry and expected alpha-overdraw potential, not actual frame rates. Existing colliders are kept unchanged; comparison should focus on the outer silhouette, not infer individual twig collision geometry.
