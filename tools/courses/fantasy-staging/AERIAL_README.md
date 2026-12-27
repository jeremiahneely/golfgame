# Aerial reference package — survey staging only

Retrieved 2026-12-27. 25/36 holes have actual georeferenced orthophoto/display imagery and 3/3 practice sites have imagery. The source manifest covers all 36 holes plus 3 practice sites. No course meshes, painted vegetation, or in-game texture are created here.

- `hole-aerials.zip`: independently georeferenced TIFF crops, each with native CRS, affine raster extent, compressed RGB JPEG-in-TIFF bands. Use the manifest per-hole source/license/dates/bounds plus source-coordinate route geometry to align with the supplied hole-specific survey geometry. This does **not** itself rotate the imagery into the composite course.
- `aerial-source-manifest.json`: explicit sources, licenses, retrieval URLs, image/extent and accuracy limitations. Web Mercator samples have projected pixel size; do not confuse it with native ground resolution.
- `aerial-qa-contact-sheet.jpg`: overview with surveyed hole centreline visual check. Not the source image.
- **Color infrared**: Royal County Down and Royal Portrush display tiles have red vegetation by design; use geometry and vegetation patterns, not true-color turf texture.
- The two Ireland 2021 coastal crops and NZ coastal crop may have offshore/no-data gaps. Banff 2025 is dry summer imagery; seasonal water extent should not overwrite the mapped named hazard.
- Most US acquisition dates are queried at one location, where available; exact capture time throughout the crop may differ. WMS mosaics do not expose flight dates in GetMap responses.

## Not bundled (11 references)

- **machrihanish-01** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **royal-dornoch-14** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **royal-troon-08** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **carnoustie-06** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **north-berwick-13** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **turnberry-10** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **cabot-cliffs-16** — Province of Nova Scotia Orthophotomap Database (GeoNOVA). Digital orthophoto purchase offered; no redistribution permission verified. https://nsgi.novascotia.ca/datalocator/indexing/
- **carnoustie-18** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **st-andrews-17** — Scottish Government APGB / Scotland orthoimagery view service. Not confirmed redistributable; APGB high-res imagery is not open data. https://www.data.gov.uk/dataset/c1e282f1-ebf6-44ec-9578-043bb0115c0e/scottish-government-orthoimagery-view-service-wms
- **royal-melbourne-06** — Victoria DTP Vicmap Imagery. High-resolution aerial imagery available through commercial licence; not approved for public repo redistribution. https://www.land.vic.gov.au/maps-and-spatial/spatial-data/vicmap-catalogue/vicmap-imagery
- **sunningdale-old-10** — Environment Agency vertical aerial photography / APGB. Project-specific licensing/coverage not verified; APGB imagery not open. https://environment.data.gov.uk/dataset/dae203a8-ba24-4c54-bab0-866b9faadb58

Do not publish proprietary aerial imagery. Use provider-controlled viewing for licensed reference sources and obtain independent permission or public-domain alternative before adding raw image bytes. The manifest provides each exact WGS84 extent to locate these aerial references.
