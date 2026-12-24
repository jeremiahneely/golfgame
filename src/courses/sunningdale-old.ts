import { BufferGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course';
import { Kit } from './kit';
import { rng } from '../physics/types';

/** Real low heath along the measured rough, interpreted as late-summer
 * purple bell heather. Static, small instanced patches are chunk-culled, do
 * not cast hundreds of thousands of shrub shadows, and work in both renderers. */
function heath(course: Course): Group {
  const group = new Group(), random = rng(1901), pos: number[] = [], rgb: number[] = [];
  const base = new Color('#393c28'), brown = new Color('#645147'), tips = ['#805269', '#98687c', '#b286a2', '#a37091', '#73506a'].map(x => new Color(x));
  for (let i = 0; i < 66; i++) {
    const a = random() * Math.PI * 2, r = Math.sqrt(random()) * .88, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const h = (.28 + .36 * random()) * (1 - .45 * r), tilt = .11 + random() * .21, w = .018 + random() * .026;
    const dx = Math.sin(a), dz = Math.cos(a), tip = tips[Math.floor(random() * tips.length)];
    const stem = [x * .72, 0, z * .72], middle = [x, h * .52, z], end = [x + tilt * dx, h, z + tilt * dz];
    const side = [w * dz, 0, -w * dx];
    for (const [p, c] of [[stem, brown], [middle.map((v,k)=>v+side[k]), base], [middle.map((v,k)=>v-side[k]), base], [middle.map((v,k)=>v+side[k]*1.15), tip], [middle.map((v,k)=>v-side[k]*1.15), tip], [end, tip.clone().multiplyScalar(.94 + random()*.18)]] as const) {
      pos.push(...p); rgb.push(c.r,c.g,c.b);
    }
    // Fine branch tips cross one another instead of solid round spheres.
    const topA = [end[0] + .022 * dz, end[1] - .10, end[2] - .022 * dx];
    const topB = [end[0] - .022 * dz, end[1] - .10, end[2] + .022 * dx];
    for (const p of [topA, topB, [end[0]+.09*dx,end[1]+.055,end[2]+.09*dz]]) { pos.push(...p);rgb.push(tip.r,tip.g,tip.b); }
  }
  const geo = new BufferGeometry();geo.setAttribute('position',new BufferAttribute(new Float32Array(pos),3));geo.setAttribute('color',new BufferAttribute(new Float32Array(rgb),3));geo.computeVertexNormals();
  const mat = new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.95});
  const chunks = new Map<string, [number,number,number][]>();
  for (const [x,z,r] of course.data.shrubs ?? []) {
    if (course.fields.fairway.bilinear(x,z)>-1.4 || course.fields.sand.bilinear(x,z)>-1 || course.fields.water.bilinear(x,z)>-1 || course.fields.path.bilinear(x,z)>-1 || course.fields.green.bilinear(x,z)>-1.4 || course.fields.tee.bilinear(x,z)>-1.4) continue;
    const key = `${Math.floor(x/100)},${Math.floor(z/100)}`,spots=chunks.get(key)??[];spots.push([x,z,r]);chunks.set(key,spots);
  }
  const axis=new Vector3(0,1,0);
  for (const sites of chunks.values()) {
    const mesh=new InstancedMesh(geo,mat,sites.length);
    for (let i=0;i<sites.length;i++) {
      const [x,z,r]=sites[i],q=new Quaternion().setFromAxisAngle(axis,random()*6.283),j=.82+random()*.31;
      mesh.setMatrixAt(i,new Matrix4().compose(new Vector3(x,course.height(x,z)-.035,z),q,new Vector3(r*j,.58+r*.19,r*(2-j))));
      const tint=new Color().setRGB(.86+random()*.18,.81+random()*.19,.87+random()*.18);mesh.setColorAt(i,tint);
    }
    mesh.receiveShadow=true;mesh.castShadow=false;mesh.computeBoundingSphere();mesh.instanceMatrix.needsUpdate=true;group.add(mesh);
  }
  return group;
}

/** Clock above the clubhouse veranda, based on the photographed black-timber
 * façade, white glazed bays, terracotta tile roof and verdigris cap. The
 * underlying surveyed building remains the actual collision volume. */
export function build(course: Course): Group {
  const out=new Group();out.add(heath(course));
  const club=course.data.buildings.find(b=>b.kind==='clubhouse');if(!club)return out;
  const kit=new Kit(),x=323.37,z=-393.76,y=club.base,angle=-.331;
  kit.at(x,y,z,angle);
  // Upper bay dormers across the green-facing elevation, painted timber and white mullions.
  const eaves=club.eaves,ridge=club.ridge,clockBottom=Math.max(eaves+.7,ridge-2.7);
  kit.within(0,0,-4.7,0,()=>{
    kit.box(-1.9,1.9,clockBottom,clockBottom+3.7,-1.28,1.3,0x332e2d)
      .box(-2.2,2.2,clockBottom+3.65,clockBottom+3.86,-1.55,1.53,0x3b5048)
      .hip(4.45,3.15,clockBottom+3.87,clockBottom+5.22,.23,.23,0x62a294)
      .pole(0,0,clockBottom+5.21,clockBottom+5.75,.065,0x41675a);
    const clock=new CylinderGeometry(1.45,1.45,.12,48);clock.rotateX(Math.PI/2);clock.translate(0,clockBottom+1.85,1.39);kit.add(clock,0xe6e1bf);
    const y=clockBottom+1.85;
    for(let i=0;i<12;i++){const a=i*Math.PI/6,xx=Math.sin(a)*1.2,yy=y+Math.cos(a)*1.2;kit.within(xx,yy,1.47,0,()=>kit.box(-.045,.045,-.09,.09,-.02,.02,0x392c24));}
    kit.box(-.055,.055,y,y+.83,1.48,1.54,0x2f3028).box(-.62,0,y-.055,y+.055,1.49,1.55,0x2f3028);
  });
  for(const at of [-8,8]) kit.within(at,0,-2.1,0,()=>{
    const lo=Math.max(3.1,eaves-.7),hi=lo+2.15;kit.box(-3.5,3.5,lo,hi,-.65,.9,0xf2f1e6).box(-3.62,3.62,hi,hi+.18,-.8,1.04,0xd5cfc0);
    for(let j=-2;j<=2;j++)kit.window(j*1.22,lo+.14,.91,1.03,hi-lo-.24,false,[2,2]);
  });
  // Veranda columns and low white rail by the putting green.
  const vH=Math.min(3.05,eaves-.4);
  kit.box(-14.8,14.8,.02,.17,.12,3.08,0xa19987,'stone');
  for(let j=-7;j<=7;j++){
    const xx=j*2;kit.box(xx-.075,xx+.075,.17,vH,2.72,2.88,0xe9e8dd);
    if(j<7&&j!==-1&&j!==0)kit.box(xx+.08,xx+1.92,.84,.94,2.72,2.88,0xe9e8dd);
  }
  kit.faces([[[-15,vH,3.15],[15,vH,3.15],[15,vH+.64,-.05],[-15,vH+.64,-.05]]],0x5e3f34);
  out.add(kit.build());return out;
}
