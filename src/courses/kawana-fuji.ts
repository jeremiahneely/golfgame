import { BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import type { Course } from '../course/course';
import { FUJI_DEM } from './kawana-fuji-dem';

/** Kawana's 13 m white lighthouse, and true angular skyline of distant Fuji.
 * Individual architectural details are an interpretation of published photographs.
 * Fuji's mesh is scaled in all axes together so the far clip does not erase it:
 * terrain bearings, slopes and apparent elevation stay unchanged. */
export function build(course: Course): Group {
  const group = new Group();
  const beacon = course.data.buildings.find(b => b.kind === 'lighthouse' && b.hidden);
  if (beacon) {
    const x = 1256.45, z = 79.16, y = beacon.base;
    const white = new MeshStandardMaterial({ color: '#f3f0e5', roughness: .8 });
    const glass = new MeshStandardMaterial({ color: '#6c838d', roughness: .3, metalness: .15 });
    const dark = new MeshStandardMaterial({ color: '#242c30', roughness: .65 });
    const cyl = (r1: number, r2: number, height: number, at: number, mat = white, ox = 0, oz = 0) => {
      const m = new Mesh(new CylinderGeometry(r1, r2, height, 20), mat);
      m.position.set(x + ox, y + at, z + oz); m.castShadow = true; m.receiveShadow = true; group.add(m);
    };
    cyl(1.3, 1.5, .65, .33);
    cyl(.78, 1.1, 9.3, 5);
    cyl(1.55, .8, 1.25, 10.05);
    cyl(1.65, 1.65, .3, 10.83);
    cyl(1.02, 1.02, 1.45, 11.7, glass);
    for (let i = 0; i < 10; i++) {
      const a = i * Math.PI / 5;
      cyl(.055, .055, 1.45, 11.7, dark, Math.cos(a) * 1.03, Math.sin(a) * 1.03);
      cyl(.032, .032, .75, 11.25, white, Math.cos(a) * 1.53, Math.sin(a) * 1.53);
    }
    cyl(.92, 1.14, .23, 12.53);
    cyl(.17, 1.0, .36, 12.81);
    cyl(.045, .045, .2, 13.02, dark);
  }

  // Terrain at its real bearing and angular height. Curvature and standard refraction
  // correction match the survey horizon. Snow cover is a stylized cool-season appearance.
  const n = 65, span = 21000, step = span / (n-1);
  const v: number[] = [], rgb: number[] = [], ix: number[] = [];
  const foot = new Color('#7b98ae'), snow = new Color('#c9d8e3');
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -36934.6 - span/2 + i*step, z = -44687.42 - span/2 + j*step;
    const elevation = FUJI_DEM[j*n+i], r2 = x*x+z*z, scale = .72;
    const y = elevation - course.data.elevation - r2/(2*6371000*1.16);
    v.push(x*scale, y*scale, z*scale);
    const shade = Math.max(-.1, Math.min(.11, (elevation-FUJI_DEM[j*n+Math.max(0,i-1)])/1400));
    const line = 2770+130*Math.sin(i*.42+j*.23)+75*Math.cos(j*.83);
    const c = foot.clone().lerp(snow, Math.max(0, Math.min(1, (elevation-line)/420))).multiplyScalar(1+shade);
    rgb.push(c.r,c.g,c.b);
    if (i < n-1 && j < n-1) { const a = j*n+i; ix.push(a,a+n,a+1,a+1,a+n,a+n+1); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v,3)); g.setAttribute('color', new Float32BufferAttribute(rgb,3)); g.setIndex(ix);
  const mountain = new Mesh(g, new MeshBasicMaterial({ vertexColors:true, side:DoubleSide, fog:false }));
  mountain.name='Mount Fuji – angular, measured terrain skyline'; group.add(mountain);
  return group;
}
