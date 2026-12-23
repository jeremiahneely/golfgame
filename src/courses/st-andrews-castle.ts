import { CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, Vector2 } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';

/**
 * The low circular clubhouse by Fraser Smart. A mapped sandstone footprint,
 * radial glazing, and a shallow standing-seam copper roof, viewed above the
 * double 9/18 green. Visual interpretation of the measured footprint and
 * published photographs; no imported photograph or logo.
 */
export function build(course: Course): Group {
  const group = new Group(), building = course.data.buildings.find(b => b.kind === 'clubhouse' && b.hidden);
  if (!building) return group;
  const kit = new Kit(), x = -29.55, z = -100.18;
  // The hillside and survey roof returns determine height; the glass is
  // visibly one storey. A skirting wall spans the sloped ground below it.
  const floor = Math.max(course.height(x, z) + .08, building.base + .35);
  const eaves = Math.max(3.3, building.base + building.eaves - floor);
  const rise = Math.max(1.15, Math.min(2.9, building.ridge - building.eaves));
  const radius = 18.55, rim = radius + .85;
  kit.at(x, floor, z, 0);
  const lower = new CylinderGeometry(radius, radius, .55, 48);
  lower.translate(0, .2, 0); kit.add(lower, 0x3c4140);
  const bays = 32, step = 2 * Math.PI / bays;
  for (let i = 0; i < bays; i++) {
    const a = i * step, width = 2 * radius * Math.tan(step / 2);
    // North and east have panoramic floor-to-ceiling bays; the entrance
    // and service elevations are predominantly local dark sandstone.
    const glazed = i >= 4 && i <= 28;
    kit.within(Math.sin(a) * radius * Math.cos(step / 2), 0, Math.cos(a) * radius * Math.cos(step / 2), a, () => {
      if (glazed) {
        kit.box(-width / 2, width / 2, .49, eaves - .18, -.2, .02, 0x426778, 'glass');
        kit.box(-width / 2, width / 2, .42, .57, -.25, .14, 0x303c3d);
        for (let j = -1; j <= 1; j++) kit.box(j * width / 2 - .065, j * width / 2 + .065, .48, eaves - .14, -.08, .15, 0x313c3c);
        if (i % 3 === 0) kit.box(width / 2 - .34, width / 2 + .15, .45, eaves, -.4, .25, 0x747875, 'stone');
        // Narrow horizontal transom just below the soffit.
        kit.box(-width / 2, width / 2, eaves - .61, eaves - .53, .015, .12, 0x293636);
      } else {
        kit.box(-width / 2, width / 2, .4, eaves - .08, -.35, .06, 0x777a75, 'stone');
        if (i === 0 || i === 1) {
          kit.box(-.95, .95, .42, 2.65, .07, .17, 0x2c4850, 'glass');
          for (const a of [-.97, 0, .97]) kit.box(a - .055, a + .055, .42, 2.69, .1, .22, 0x5d5044);
        } else {
          kit.box(-.8, .8, 1.15, 2.65, .07, .13, 0x405a65, 'glass');
          kit.box(-.83, .83, 2.61, 2.71, .1, .2, 0x5d5044);
        }
      }
    });
  }
  // Copper fascia and shallow convex roof. Slightly weathered brown-green
  // patina rather than glossy red metal; the original roof is copper.
  const fascia = new CylinderGeometry(rim, rim, .24, 96);
  fascia.translate(0, eaves - .12, 0); kit.add(fascia, 0x6e4c3c);
  const profile = [
    new Vector2(0, eaves + rise), new Vector2(rim * .12, eaves + rise - .025),
    new Vector2(rim * .38, eaves + rise * .88), new Vector2(rim * .66, eaves + rise * .58),
    new Vector2(rim * .88, eaves + rise * .22), new Vector2(rim, eaves),
  ];
  const roof = new Mesh(new LatheGeometry(profile, 96), new MeshStandardMaterial({ color: 0x776354, roughness: .75, metalness: .36, side: 2 }));
  roof.position.set(x, floor, z); roof.castShadow = true; roof.receiveShadow = true; group.add(roof);
  // Native copper panels run radially from the apex down to the eaves.
  const heightAt = (r: number): number => {
    for (let i = 1; i < profile.length; i++) { const a = profile[i - 1], b = profile[i]; if (r <= b.x) return a.y + (b.y - a.y) * (r - a.x) / (b.x - a.x); }
    return eaves;
  };
  const strips: number[][][] = [];
  for (let a = 0; a < 80; a++) {
    const t = a * Math.PI / 40;
    for (let i = 1; i < profile.length; i++) { const r = profile[i - 1].x + .12, s = profile[i].x - .02, y = heightAt(r) + .028, v = heightAt(s) + .028; const u = .023;
      strips.push([[Math.sin(t) * r - Math.cos(t) * u, y, Math.cos(t) * r + Math.sin(t) * u], [Math.sin(t) * s - Math.cos(t) * u, v, Math.cos(t) * s + Math.sin(t) * u],
        [Math.sin(t) * s + Math.cos(t) * u, v, Math.cos(t) * s - Math.sin(t) * u], [Math.sin(t) * r + Math.cos(t) * u, y, Math.cos(t) * r - Math.sin(t) * u]]);
    }
  }
  kit.faces(strips, 0x50483f);
  // Clubhouse supplies a modest terrace and benches below the glazed bays.
  for (let i = 7; i < 26; i += 4) {
    const a = i * step, bx = Math.sin(a) * (radius + 1.8), bz = Math.cos(a) * (radius + 1.8);
    kit.within(bx, -.15, bz, a, () => {
      kit.box(-1.2, 1.2, .42, .52, -.24, .24, 0x6d6355);
      for (const e of [-.82,.82]) kit.box(e - .07,e + .07,0,.42,-.19,.19,0x3f4545);
    });
  }
  group.add(kit.build());
  // The view from the headland goes towards the medieval burgh. The same
  // surveyed tower locations/heights as the Old Course are used, in this
  // course's unrotated BNG frame. These silhouettes are distant scenery only.
  const skyline = new Kit();
  const tower = (e: number, n: number, datum: number, width: number, shaft: number, top: number) => {
    const w = width / 2;
    skyline.at(349000 + e - 353700, datum + 5 - course.data.elevation, 715500 - (717000 + n), .3)
      .box(-w, w, -3, shaft, -w, w, 0x9d927d)
      .box(-w - .3, w + .3, shaft - .9, shaft, -w - .3, w + .3, 0x9d927d);
    skyline.around(width, width, (_w,q) => skyline.box(-w * .35,w * .35,shaft - 7,shaft - 2.2,q,q + .05,0x414342));
    if (top > shaft) skyline.pole(0,0,shaft,top,w * .95,0x8d8575,8,.1);
  };
  tower(1974,-159,14.5,8,30,44.7);
  tower(1895,-342,16,7,24,34.8);
  tower(2390,-340,13,6.4,33,33);
  tower(1527,-270,14.7,5.5,19,30.9);
  for (const offset of [-5.5,5.5]) tower(2347+offset*.3,-319+offset,13.3,2.4,27,30.9);
  group.add(skyline.build());
  return group;
}
