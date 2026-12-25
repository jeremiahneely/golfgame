import { BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial, Color, Group, DoubleSide, SRGBColorSpace } from 'three';
import type { Course } from '../course/course';
import { bands, scale, packed, peaks } from './crans-sur-sierre-skyline';

/**
 * Alpine visual landmarks. Geometry uses the same geographically sampled rings
 * as the normal horizon, with an elevation/aspect-based late-summer snow and
 * exposed-rock treatment. Local survey terrain and all collisions are unchanged.
 * Standard vertex colours rather than custom GLSL so WebGL and WebGPU both work.
 */
export function build(course: Course): Group {
  const group = new Group(); group.userData.painted = 2300;
  const d = course.data.horizon, n = (d.rings - bands) * d.spokes;
  const binary = Uint8Array.from(atob(packed), c => c.charCodeAt(0));
  const values = new Int16Array(binary.buffer);
  if (values.length !== n * 2) throw new Error('Crans horizon data does not match its terrain');
  const rows = d.rings - bands, stride = d.spokes + 1;
  const positions = new Float32Array(rows * stride * 3), colours = new Float32Array(rows * stride * 4), indices: number[] = [];
  const radius = (r: number) => d.r0 * (d.r1 / d.r0) ** ((r + bands) / (d.rings - 1));
  const at = (r: number, s: number) => Math.max(0, Math.min(rows - 1, r)) * d.spokes + ((s + d.spokes) % d.spokes);
  const alt = (r: number, s: number) => values[n + at(r, s)];
  const rel = (r: number, s: number) => values[at(r, s)] * scale;
  const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
  const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const color = new Color();
  function paint(x: number, z: number, r: number, up: number, dx: number, dz: number): Color {
      const steep = Math.hypot(dx, dz), ny = 1 / Math.hypot(1, steep);
      const aspect = clamp((-dx * -0.95 - dz * .75 + .5) * ny);
      const noise = .5 * Math.sin(x * .013 + Math.sin(z * .009) * 2.7) + .5 * Math.sin(z * .006 + x * .003);
      const cool = dz < 0 ? -105 : 100;
      const snow = smooth(2550 + cool + 110 * noise, 2900 + cool + 150 * noise, up) * (1 - .5 * smooth(.9, 2.2, steep));
      const treeline = smooth(1950, 2450, up + noise * 75), exposed = smooth(.45, 1.5, steep);
      const rock = [.34 + .30 * aspect, .35 + .29 * aspect, .38 + .26 * aspect];
      const meadow = [.33 + .24 * aspect, .39 + .23 * aspect, .23 + .15 * aspect];
      const fir = [.21 + .17 * aspect, .27 + .17 * aspect, .21 + .12 * aspect];
      const ice = [.74 + .40 * aspect, .81 + .32 * aspect, .92 + .2 * aspect];
      const haze = clamp(1 - Math.exp(-r / 42000), 0, .5);
      const air = [.55, .68, .82];
      const surface = rock.map((v, k) => {
        const grass = fir[k] * (1 - treeline) + meadow[k] * treeline;
        const stone = grass * (1 - Math.max(exposed, treeline * .82)) + v * Math.max(exposed, treeline * .82);
        return (stone * (1 - snow) + ice[k] * snow) * (1 - haze) + air[k] * haze;
      });
      return color.setRGB(surface[0], surface[1], surface[2], SRGBColorSpace);
  }
  for (let row = 0; row < rows; row++) {
    const r = radius(row), dr = Math.max(1, radius(Math.min(rows - 1, row + 1)) - radius(Math.max(0, row - 1))), ds = r * 4 * Math.PI / d.spokes;
    for (let j = 0; j <= d.spokes; j++) {
      const i = row * stride + j, t = (j / d.spokes) * Math.PI * 2, u = j % d.spokes;
      const x = d.x + Math.sin(t) * r, z = d.z - Math.cos(t) * r, up = alt(row, u), y = rel(row, u);
      // A small vertical offset accounts for the terrain quantization and prevents z-fighting.
      positions.set([x, y + 1.15 + r * .0015, z], i * 3);
      const dyR = (rel(row + 1, u) - rel(row - 1, u)) / dr;
      const dyA = (rel(row, u + 1) - rel(row, u - 1)) / ds;
      const dx = dyR * Math.sin(t) + dyA * Math.cos(t), dz = -dyR * Math.cos(t) + dyA * Math.sin(t);
      paint(x, z, r, up, dx, dz);
      // Match the foreground terrain before covering everything beyond it, valley floor and all, so that no fog bank shows below the peaks.
      const a = smooth(2300, 5200, r);
      colours.set([color.r, color.g, color.b, a], i * 4);
      if (row < rows - 1 && j < d.spokes) {
        const k = i + stride;
        indices.push(i, i + 1, k, i + 1, k + 1, k);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(positions, 3));
  geo.setAttribute('color', new BufferAttribute(colours, 4));
  geo.setIndex(indices);
  // Render after the opaque horizon; alpha fades the snow treatment into actual
  // nearby woodland material. No world shader change or per-frame work.
  const mat = new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1, fog: false, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); mat.userData.far = true;
  const alpine = new Mesh(geo, mat); alpine.name = 'Geographic Alpine rock and snow'; alpine.renderOrder = 1;
  group.add(alpine);
  // The stock polar grid is not dense enough to resolve the sharp Matterhorn
  // and Mont Blanc summits. Both surveyed 10m tiles are separately sampled at
  // 100m and projected at their real bearings. Beyond 50 km only, radial and
  // vertical ranges are proportionally compressed to fit the 60 km camera.
  for (const peak of peaks) {
    const bytes = Uint8Array.from(atob(peak.samples), c => c.charCodeAt(0));
    const h = new Int16Array(bytes.buffer), w = peak.n, pos = new Float32Array(w*w*3), col = new Float32Array(w*w*4), faces: number[] = [];
    const get = (i: number, j: number) => h[Math.max(0,Math.min(w-1,i))*w+Math.max(0,Math.min(w-1,j))];
    for (let row=0; row<w; row++) for (let j=0; j<w; j++) {
      const i=row*w+j, up=get(row,j), e=peak.e0+j*peak.step-2602000, z=1128000-(peak.n0+row*peak.step);
      const real = Math.hypot(e-d.x,z-d.z), shown = real<=50000?real:50000+(real-50000)/6, ratio=shown/real;
      const x=d.x+(e-d.x)*ratio, zz=d.z+(z-d.z)*ratio;
      const y=(up-course.data.elevation-real*real/(2*6371000*1.16))*ratio;
      pos.set([x,y+2.5,zz],i*3);
      paint(x,zz,shown,up,(get(row,j+1)-get(row,j-1))/(2*peak.step),-(get(row+1,j)-get(row-1,j))/(2*peak.step));
      const alpha=smooth(0,3,Math.min(row,j,w-1-row,w-1-j))*smooth(2200,2800,up);
      col.set([color.r,color.g,color.b,alpha],i*4);
      if(row<w-1 && j<w-1) faces.push(i,i+1,i+w,i+1,i+w+1,i+w);
    }
    const geom = new BufferGeometry();
    geom.setAttribute('position',new BufferAttribute(pos,3));geom.setAttribute('color',new BufferAttribute(col,4));geom.setIndex(faces);
    const slope = new Mesh(geom,mat); slope.name=peak.e0<2580000?'Mont Blanc measured summit':'Matterhorn measured summit';slope.renderOrder=2;group.add(slope);
  }
  return group;
}
